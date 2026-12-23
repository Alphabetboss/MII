"""Voice routing and validation tests; no actual sound is played."""
import importlib.util
import unittest
import wave
from pathlib import Path
from unittest.mock import patch
from test_core import config

@unittest.skipUnless(importlib.util.find_spec('requests'), 'requests not installed')
class VoiceTests(unittest.TestCase):
    def setUp(self):
        from ingenious_irrigation.voice import OfflineVoiceService
        with patch.object(OfflineVoiceService, '_discover_macos_voices', return_value=['Samantha (English (US))', 'Flo (English (US))']), patch.object(config, 'ASTRA_LOCAL_VOICE_ENGINE', 'AUTO'), patch.object(config, 'ASTRA_TTS_PROVIDER', 'AUTO'), patch.object(config, 'ASTRA_VOICE_NAME', 'Samantha'):
            self.voice = OfflineVoiceService()
        self.voice.remote_audio_dir = config.DATA_DIR

    def test_macos_voice_default_and_validation(self):
        self.assertEqual(self.voice.engine_name, 'macos_say')
        self.assertEqual(self.voice._macos_voice(), 'Samantha (English (US))')
        with self.assertRaises(ValueError):
            self.voice._macos_voice('unrecognized voice')

    def test_native_render_validates_samples(self):
        def fake_say(args, **kwargs):
            path = Path(args[args.index('-o') + 1])
            with wave.open(str(path), 'wb') as out:
                out.setnchannels(1); out.setsampwidth(2); out.setframerate(22050); out.writeframes(b'\0\0' * 100)
            self.assertEqual(kwargs['input'], 'Test preview')
        with patch('ingenious_irrigation.voice.subprocess.run', side_effect=fake_say):
            result = self.voice._render_macos_audio('Test preview', 'preview', 'Samantha (English (US))')
        self.assertTrue(result['ok'])
        self.assertTrue(result['audio_url'].endswith('.wav'))

    def test_native_error_falls_back_cleanly(self):
        with patch('ingenious_irrigation.voice.subprocess.run', side_effect=OSError('mock failure')):
            result = self.voice._render_macos_audio('Test preview', 'preview', 'Samantha (English (US))')
        self.assertFalse(result['ok'])
