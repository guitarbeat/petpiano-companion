"""Use the shared Pet Piano CLI protocol from Python scripts."""

import json
from pathlib import Path
import subprocess


class PianoError(RuntimeError):
    """The CLI returned an error or an invalid response."""


class Piano:
    def __init__(self, device: str | None = None, *, node: str = "node"):
        self.device = device
        self.node = node
        self._cli = Path(__file__).resolve().parent / "cli" / "petpiano.mjs"

    def read(self) -> dict:
        return self._run("read", live=True)

    def sample(self) -> dict:
        return self._run("sample", live=False)

    def set(self, setting: str, *values: str | int) -> dict:
        """Pass a setting and values as shown in the CLI's set help."""
        snapshot = self._run("set", setting, *(str(value) for value in values), live=True)
        if snapshot.get("settingVerified") is not True:
            raise PianoError("The piano did not confirm the requested setting.")
        return snapshot

    def set_training(self, level: int | str) -> dict:
        return self.set("training", level)

    def _run(self, *args: str, live: bool) -> dict:
        command = [self.node, str(self._cli), *args]
        if live and self.device:
            command.extend(("--device", self.device))
        try:
            result = subprocess.run(
                command, capture_output=True, text=True, timeout=30, check=False
            )
        except (OSError, subprocess.TimeoutExpired) as error:
            message = "Could not run the Pet Piano CLI."
            if args[0] == "set":
                message += " Change unconfirmed. Read the piano again before retrying."
            raise PianoError(message) from error
        if result.returncode:
            raise PianoError(result.stderr.strip() or f"CLI exited with status {result.returncode}.")
        try:
            response = json.loads(result.stdout)
        except ValueError as error:
            raise PianoError("The CLI returned invalid JSON.") from error
        version = response.get("schemaVersion") if isinstance(response, dict) else None
        if type(version) is not int or version != 2:
            raise PianoError("Unsupported Pet Piano response version.")
        snapshots = response.get("snapshots")
        if not isinstance(snapshots, list) or len(snapshots) != 1 or not isinstance(snapshots[0], dict):
            raise PianoError("Expected one snapshot from the Pet Piano CLI.")
        return snapshots[0]
