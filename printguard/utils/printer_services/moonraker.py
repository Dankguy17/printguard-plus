from typing import Dict

import requests

from ...models import (FileInfo, JobInfoResponse, PrinterState,
                       PrinterTemperatures, Progress, TemperatureReading)


class MoonrakerClient:
    """Client for querying and controlling a Klipper printer via Moonraker."""

    def __init__(self, base_url: str, api_key: str = ""):
        self.base_url = base_url.rstrip("/")
        self.headers = {
            "Content-Type": "application/json",
        }
        if api_key:
            self.headers["X-Api-Key"] = api_key

    def _query_objects(self, objects: Dict) -> Dict:
        resp = requests.post(
            f"{self.base_url}/printer/objects/query",
            headers=self.headers,
            json={"objects": objects},
            timeout=10,
        )
        resp.raise_for_status()
        return resp.json().get("result", {}).get("status", {})

    def _post(self, path: str) -> None:
        resp = requests.post(
            f"{self.base_url}{path}",
            headers=self.headers,
            timeout=10,
        )
        resp.raise_for_status()

    def get_printer_info(self) -> Dict:
        resp = requests.get(
            f"{self.base_url}/printer/info",
            headers=self.headers,
            timeout=10,
        )
        resp.raise_for_status()
        return resp.json().get("result", {})

    def get_job_info(self) -> JobInfoResponse:
        status = self._query_objects({
            "print_stats": None,
            "virtual_sdcard": None,
        })
        print_stats = status.get("print_stats", {})
        virtual_sdcard = status.get("virtual_sdcard", {})

        completion = virtual_sdcard.get("progress")
        file_position = virtual_sdcard.get("file_position")
        filename = print_stats.get("filename")
        print_duration = print_stats.get("print_duration")
        print_time_left = None
        if completion not in (None, 0) and print_duration is not None:
            estimated_total = print_duration / completion
            print_time_left = max(0, int(estimated_total - print_duration))

        file_info = FileInfo(name=filename, origin="local")
        return JobInfoResponse(
            job={
                "file": file_info.model_dump(exclude_none=True),
                "filename": filename,
                "message": print_stats.get("message"),
            },
            progress=Progress(
                completion=completion * 100 if completion is not None else None,
                filepos=file_position,
                printTime=int(print_duration) if print_duration is not None else None,
                printTimeLeft=print_time_left,
            ),
            state=(print_stats.get("state") or "unknown").title(),
            error=print_stats.get("message"),
        )

    def cancel_job(self) -> None:
        self._post("/printer/print/cancel")

    def pause_job(self) -> None:
        self._post("/printer/print/pause")

    def get_printer_temperatures(self) -> Dict[str, TemperatureReading]:
        status = self._query_objects({
            "extruder": ["temperature", "target"],
            "heater_bed": ["temperature", "target"],
        })
        extruder = status.get("extruder", {})
        heater_bed = status.get("heater_bed", {})
        readings = {}
        if extruder:
            readings["tool0"] = TemperatureReading(
                actual=extruder.get("temperature", 0.0),
                target=extruder.get("target"),
                offset=0.0,
            )
        if heater_bed:
            readings["bed"] = TemperatureReading(
                actual=heater_bed.get("temperature", 0.0),
                target=heater_bed.get("target"),
                offset=0.0,
            )
        return readings

    def get_printer_state(self) -> PrinterState:
        printer_info = self.get_printer_info()
        temperatures = self.get_printer_temperatures()
        tool0_temp = temperatures.get("tool0")
        bed_temp = temperatures.get("bed")
        try:
            job_info = self.get_job_info()
        except Exception:
            job_info = None
        return PrinterState(
            connection_state=printer_info.get("state"),
            jobInfoResponse=job_info,
            temperatureReading=PrinterTemperatures(
                nozzle_actual=tool0_temp.actual if tool0_temp else None,
                nozzle_target=tool0_temp.target if tool0_temp else None,
                bed_actual=bed_temp.actual if bed_temp else None,
                bed_target=bed_temp.target if bed_temp else None,
            ),
        )
