// A pretend Supabase for tests and the family demo: a real Postgres (PGlite) inside this process,
// with the real migrations, behind just enough of Supabase's REST interface for supabase-js.
// Nothing here ever talks to the internet, and everything is gone when the process stops.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const site = resolve(process.cwd());
const MIGRATIONS = ['000_full_schema.sql', '001_bohdi_claim.sql', '002_elma_levels.sql', '004_pixel_clock.sql', '005_pixel_clock_cloud.sql'];

const name = (value) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) throw Object.assign(new Error(`bad name ${value}`), { code: 'PGRST100' });
  return `"${value}"`;
};
const text = (value) => (value === null || value === undefined ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`);
const literal = (value) => (value !== null && typeof value === 'object' ? text(JSON.stringify(value)) : text(value));

const NOT_FILTERS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
const COMPARE = { eq: '=', neq: '<>', lt: '<', lte: '<=', gt: '>', gte: '>=' };

function where(params) {
  const parts = [];
  for (const [column, raw] of params) {
    if (NOT_FILTERS.has(column)) continue;
    const [, op, value] = raw.match(/^(\w+)\.([\s\S]*)$/) ?? [];
    if (COMPARE[op]) parts.push(`${name(column)} ${COMPARE[op]} ${text(value)}`);
    else if (op === 'is') parts.push(`${name(column)} IS ${{ null: 'NULL', true: 'TRUE', false: 'FALSE' }[value]}`);
    else if (op === 'in') parts.push(`${name(column)} IN (${value.slice(1, -1).split(',').map((v) => text(v.replace(/^"|"$/g, ''))).join(',')})`);
    else throw Object.assign(new Error(`filter ${raw} is not in the pretend Supabase`), { code: 'PGRST100' });
  }
  return parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
}

const columns = (params) => {
  const list = params.get('select') || '*';
  return list === '*' ? '*' : list.split(',').map((part) => {
    const [, alias, column, key] = part.trim().match(/^(?:(\w+):)?(\w+)(?:->>(\w+))?$/) ?? [];
    return `${name(column ?? part)}${key ? `->>${text(key)}` : ''}${alias ? ` AS ${name(alias)}` : ''}`;
  }).join(', ');
};

const json = (body, status = 200, headers = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export async function createFakeSupabase() {
  const db = await PGlite.create();
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;');
  for (const file of MIGRATIONS) await db.exec(readFileSync(join(site, 'migrations', file), 'utf8'));
  await db.exec('SET ROLE service_role');      // like the site: no more rights than the migrations give it

  const rows = async (sql) => (await db.query(`WITH r AS (${sql}) SELECT COALESCE(json_agg(r), '[]'::json) AS out FROM r`)).rows[0].out;

  async function run(request) {
    const url = new URL(request.url);
    const params = url.searchParams;
    const prefer = request.headers.get('prefer') || '';
    const one = (request.headers.get('accept') || '').includes('vnd.pgrst.object');
    const path = url.pathname.replace(/^\/rest\/v1\//, '');
    let out;
    let extra = {};

    if (path.startsWith('rpc/')) {
      const args = Object.entries(await request.json()).map(([key, value]) => `${name(key)} := ${literal(value)}`);
      out = (await db.query(`SELECT COALESCE(json_agg(r), '[]'::json) AS out FROM ${name(path.slice(4))}(${args.join(', ')}) r`)).rows[0].out;
      return json(out);
    }
    const table = name(path);
    if (request.method === 'GET' || request.method === 'HEAD') {
      const order = (params.get('order') || '').split(',').filter(Boolean).map((part) => {
        const [column, ...how] = part.split('.');
        return `${name(column)} ${how.includes('desc') ? 'DESC' : 'ASC'}`;
      });
      const limit = params.get('limit') ? ` LIMIT ${Number(params.get('limit'))}` : '';
      const offset = params.get('offset') ? ` OFFSET ${Number(params.get('offset'))}` : '';
      out = await rows(`SELECT ${columns(params)} FROM ${table}${where(params)}${order.length ? ` ORDER BY ${order.join(', ')}` : ''}${limit}${offset}`);
      if (prefer.includes('count=exact')) {
        const total = (await db.query(`SELECT COUNT(*)::int AS n FROM ${table}${where(params)}`)).rows[0].n;
        extra = { 'content-range': `${out.length ? `0-${out.length - 1}` : '*'}/${total}` };
      }
      if (request.method === 'HEAD') return new Response(null, { status: 200, headers: extra });
    } else if (request.method === 'DELETE') {
      out = await rows(`DELETE FROM ${table}${where(params)} RETURNING ${columns(params)}`);
    } else {
      const body = await request.json();
      const list = Array.isArray(body) ? body : [body];
      const keys = [...new Set(list.flatMap((row) => Object.keys(row)))].map(name);
      if (request.method === 'PATCH') {
        const from = `(SELECT ${keys.join(', ')} FROM jsonb_populate_record(NULL::${table}, ${text(JSON.stringify(body))}::jsonb))`;
        out = await rows(`UPDATE ${table} SET (${keys.join(', ')}) = ${from}${where(params)} RETURNING ${columns(params)}`.replace(/SET \(("[^",]+")\) =/, 'SET $1 ='));
      } else {
        const target = params.get('on_conflict');
        const conflict = !prefer.includes('resolution=') ? ''
          : ` ON CONFLICT (${(target || 'id').split(',').map(name).join(', ')}) DO ${prefer.includes('ignore-duplicates') ? 'NOTHING' : `UPDATE SET ${keys.map((k) => `${k} = EXCLUDED.${k}`).join(', ')}`}`;
        out = await rows(`INSERT INTO ${table} (${keys.join(', ')}) SELECT ${keys.join(', ')} FROM jsonb_populate_recordset(NULL::${table}, ${text(JSON.stringify(list))}::jsonb)${conflict} RETURNING ${columns(params)}`);
      }
    }
    if (one) {
      if (out.length !== 1) return json({ code: 'PGRST116', message: 'not one row', details: `${out.length} rows` }, 406);
      return json(out[0], 200, extra);
    }
    if (request.method !== 'GET' && !prefer.includes('return=representation')) return json(null, 204);
    return json(out, 200, extra);
  }

  return {
    db,
    /** The REST interface: a web Request in, a web Response out. */
    async handle(request) {
      try {
        return await run(request);
      } catch (error) {
        return json({ code: error.code ?? 'XX000', message: error.message }, 400);
      }
    },
    /** Raw SQL with all rights (tests look behind the curtain, or turn the clock back). */
    async sql(query, values) {
      await db.exec('RESET ROLE');
      try {
        return (await db.query(query, values)).rows;
      } finally {
        await db.exec('SET ROLE service_role');
      }
    },
    close: () => db.close(),
  };
}
