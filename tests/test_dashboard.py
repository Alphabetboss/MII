"""Full Flask simulation smoke tests; requires requirements-laptop.txt."""
import importlib.util
import unittest
from unittest.mock import patch
# Establish the same isolated mock environment before importing the Flask app.
from test_core import config

@unittest.skipUnless(all(importlib.util.find_spec(x) for x in ('flask', 'cv2', 'numpy', 'requests')), 'Portable dependencies not installed')
class DashboardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import app
        cls.module = app
        cls.client = app.app.test_client()

    def tearDown(self):
        self.module.controller.stop_all()

    def test_pages_and_services(self):
        for path in ('/', '/details', '/ai-settings', '/sprinkler-settings', '/health', '/api/telemetry', '/api/system/status', '/api/astra/brief'):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 200)
        self.assertTrue(callable(self.module.service._tick))
        self.assertTrue(callable(self.module.vision.detect_water_flow))
        self.assertTrue(callable(self.module.voice.speak))

    def test_manual_controls_and_validation(self):
        self.assertEqual(self.client.post('/api/zone/1/run', json={'minutes': 1}).status_code, 200)
        self.assertEqual(self.client.post('/api/zone/1/stop', json={}).status_code, 200)
        self.assertEqual(self.client.post('/api/schedule/update', json={'zone': 999}).status_code, 400)
        self.assertEqual(self.client.post('/api/schedule/update', json=[]).status_code, 400)
        self.assertEqual(self.client.post('/api/zone/999/analyze', json={}).status_code, 400)

    def test_settings_are_shared_with_service(self):
        self.client.post('/api/settings/ai', json={'astra_enabled': False})
        self.assertFalse(self.module.service._load_runtime_ai_settings()['astra_enabled'])
        self.client.post('/api/settings/ai', json={'astra_enabled': True})

    def test_leak_requires_corroboration(self):
        svc = self.module.service
        ctl = self.module.controller
        ctl.start_zone(1, 1)
        analysis = {'water_detection': {'detected': True}, 'telemetry': {'soil_moisture_pct': 42, 'pressure_psi': 45}}
        self.assertFalse(svc._handle_water_detection({}, ctl.status(), analysis))
        self.assertTrue(ctl.status()['watering'])
        analysis['telemetry']['soil_moisture_pct'] = 85
        with patch.object(svc, '_log_incident'):
            self.assertTrue(svc._handle_water_detection({}, ctl.status(), analysis))
        self.assertFalse(ctl.status()['watering'])
