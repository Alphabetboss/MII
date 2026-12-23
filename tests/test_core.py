"""Hardware-free regression tests. Never connect a real relay or camera."""
import os
import tempfile
import unittest
from datetime import datetime

_tmp = tempfile.TemporaryDirectory()
os.environ.update(II_DATA_ROOT=_tmp.name, II_ENV_FILE='does-not-exist.env',
                  II_SIMULATION_MODE='1', II_HARDWARE_BACKEND='MOCK',
                  II_SENSOR_BACKEND='LOCAL', II_ZONE_IDS='1,2',
                  II_AUTONOMY_ENABLED='0', II_ASTRA_LOCAL_VOICE='0')
from ingenious_irrigation import config
from ingenious_irrigation.controller import IrrigationController
from ingenious_irrigation.schedule import ScheduleStore
from ingenious_irrigation.utils import read_json, write_json


class CoreTests(unittest.TestCase):
    def setUp(self):
        self.controller = IrrigationController(config.ZONE_PINS)
        config.SCHEDULE_FILE.unlink(missing_ok=True)
        self.schedule = ScheduleStore()

    def tearDown(self):
        self.controller.stop_all()

    def test_one_zone_and_timer_identity(self):
        self.assertTrue(self.controller.start_zone(1, 1)['ok'])
        previous = self.controller._run_token
        self.assertTrue(self.controller.start_zone(1, 2)['ok'])
        self.controller._timer_stop(1, 'old_timer', previous)
        self.assertTrue(self.controller.status()['watering'])
        self.assertTrue(self.controller.start_zone(2, 1)['ok'])
        self.assertEqual(self.controller.status()['zones'], {1: False, 2: True})

    def test_invalid_inputs(self):
        self.assertFalse(self.controller.start_zone(999, 1)['ok'])
        self.assertFalse(self.controller.start_zone(1, 241)['ok'])
        with self.assertRaises(ValueError):
            self.schedule.update_zone(999, minutes=5)
        self.assertEqual(self.schedule.update_zone(1, minutes=300)['minutes'], 240)
        self.assertEqual(self.schedule.update_zone(1, days_of_week=5)['days_of_week'], [])

    def test_daily_schedule(self):
        now = datetime(2026, 12, 23, 5, 0)
        self.assertEqual(len(self.schedule.due_zones(now)), 2)
        self.schedule.mark_ran(1, now)
        self.assertEqual([item['zone'] for item in self.schedule.due_zones(now)], [2])

    def test_atomic_json(self):
        path = config.DATA_DIR / 'test.json'
        write_json(path, {'a': 1})
        write_json(path, {'a': 2})
        self.assertEqual(read_json(path, {}), {'a': 2})

if __name__ == '__main__':
    unittest.main()
