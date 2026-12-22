# alarm.py - the alarm runs in the background, whatever app is on screen.
# The OS calls check() every frame; when it returns True the OS jumps to the Clock app.


class Alarm:
    def __init__(self, settings):
        self.s = settings
        self.ringing = False
        self.snooze_until = None   # in ms (monotonic)
        self.last_minute = -1

    def check(self, t, now_ms):
        """Returns True at the moment the alarm starts ringing."""
        due = False
        if t.tm_min != self.last_minute:
            self.last_minute = t.tm_min
            due = bool(self.s.get("alarm_on")) and t.tm_hour == self.s.get("alarm_hour") \
                and t.tm_min == self.s.get("alarm_min")
        if self.snooze_until is not None and now_ms >= self.snooze_until:
            due, self.snooze_until = True, None
        if due and not self.ringing:
            self.ringing = True
            return True
        return False

    def snooze(self, now_ms):
        self.ringing = False
        self.snooze_until = now_ms + self.s.get("snooze_min", 9) * 60000

    def off(self):
        self.ringing = False
        self.snooze_until = None
