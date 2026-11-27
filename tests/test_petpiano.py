import json
import subprocess
import unittest
from unittest.mock import patch

from petpiano import Piano, PianoError


class PianoTests(unittest.TestCase):
    def test_sample_from_real_cli(self):
        snapshot = Piano().sample(grams_per_portion=2)
        self.assertEqual(snapshot["values"]["firmwareVolume"], 4)
        self.assertIn("estimatedGrams", snapshot["values"]["upstream"])

    @patch("petpiano.subprocess.run")
    def test_training_command_and_verified_response(self, run):
        snapshot = {"settingVerified": True}
        run.return_value = subprocess.CompletedProcess(
            [], 0, json.dumps({"schemaVersion": 1, "snapshots": [snapshot]}), ""
        )
        self.assertEqual(Piano("chosen-device").set_training(4), snapshot)
        self.assertEqual(
            run.call_args.args[0][2:],
            ["set", "training", "4", "--device", "chosen-device"],
        )

    @patch("petpiano.subprocess.run")
    def test_invalid_response_and_write_failure(self, run):
        for output, message in [
            ("no JSON", "invalid JSON"),
            ('{"schemaVersion":2,"snapshots":[{}]}', "response version"),
            ('{"schemaVersion":1,"snapshots":[]}', "one snapshot"),
            ('{"schemaVersion":1,"snapshots":[{"settingVerified":false}]}', "did not confirm"),
        ]:
            with self.subTest(output=output), self.assertRaisesRegex(PianoError, message):
                run.return_value = subprocess.CompletedProcess([], 0, output, "")
                Piano().set_training(4)
        run.return_value = subprocess.CompletedProcess([], 1, "", "Bluetooth disconnected.")
        with self.assertRaisesRegex(PianoError, "Bluetooth disconnected"):
            Piano().read()
