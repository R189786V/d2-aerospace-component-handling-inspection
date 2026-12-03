import json
import logging
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional, Set
import paho.mqtt.client as mqtt

logger = logging.getLogger("d2.mqtt")


class GaoMqttGatewayService:
    """
    Integrates the GAO 217030 BLE gateway over authenticated MQTT (port 61613).
    Never sends servo commands over beacon-command topic.
    """

    def __init__(
        self,
        *,
        host: str,
        port: int,
        username: str,
        password: str,
        gateway_id: str,
        adv_topic: str,
        action_resp_topic: str,
        on_valid_advertisement: Callable[[Dict[str, Any]], None],
    ) -> None:
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.gateway_id = gateway_id
        self.adv_topic = adv_topic
        self.action_resp_topic = action_resp_topic
        self.on_valid_advertisement = on_valid_advertisement

        self.connected = False
        self.authenticated = False
        self.received_count = 0
        self.rejected_count = 0
        self.seen_signatures: Set[str] = set()
        self.client: Optional[mqtt.Client] = None

    def connect(self) -> None:
        if not self.username or not self.password:
            raise ValueError("MQTT credentials must be provided via environment secrets (anonymous disabled).")

        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"d2-backend-{self.gateway_id}")
        client.username_pw_set(self.username, self.password)
        client.on_connect = self._on_connect
        client.on_disconnect = self._on_disconnect
        client.on_message = self._on_message
        client.reconnect_delay_set(min_delay=1, max_delay=30)
        client.connect_async(self.host, self.port, keepalive=30)
        client.loop_start()
        self.client = client

    def disconnect(self) -> None:
        if self.client:
            self.client.loop_stop()
            self.client.disconnect()
        self.connected = False

    def _on_connect(self, client, _userdata, _flags, reason_code, _properties=None) -> None:
        if reason_code == 0:
            self.connected = True
            self.authenticated = True
            client.subscribe(self.adv_topic, qos=0)
            client.subscribe(self.action_resp_topic, qos=0)
            logger.info("Connected to MQTT broker %s:%s", self.host, self.port)
        else:
            self.connected = False
            self.authenticated = False
            logger.error("MQTT connection refused: %s", reason_code)

    def _on_disconnect(self, _client, _userdata, _flags, _reason_code, _properties=None) -> None:
        self.connected = False
        logger.warning("MQTT broker disconnected")

    def _on_message(self, _client, _userdata, msg) -> None:
        self.process_raw_payload(msg.topic, msg.payload.decode("utf-8", errors="replace"))

    def process_raw_payload(self, topic: str, raw_text: str) -> Dict[str, Any]:
        try:
            payload = json.loads(raw_text)
        except json.JSONDecodeError:
            self.rejected_count += 1
            return {"accepted": False, "reason": "Malformed JSON payload"}

        if not isinstance(payload, dict) or not payload.get("mac"):
            self.rejected_count += 1
            return {"accepted": False, "reason": "Missing sensor MAC identity"}

        ts = payload.get("timestamp")
        if not ts:
            self.rejected_count += 1
            return {"accepted": False, "reason": "Missing timestamp"}

        try:
            parsed_ts = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
            age = abs((datetime.now(timezone.utc) - parsed_ts).total_seconds())
            if age > 15.0:
                self.rejected_count += 1
                return {"accepted": False, "reason": f"Stale advertisement ({age:.1f}s old)"}
        except ValueError:
            self.rejected_count += 1
            return {"accepted": False, "reason": "Invalid ISO timestamp"}

        sig = f"{payload.get('mac')}|{ts}|{payload.get('seq_start', '')}"
        if sig in self.seen_signatures:
            self.rejected_count += 1
            return {"accepted": False, "reason": "Duplicate gateway message"}
        self.seen_signatures.add(sig)
        if len(self.seen_signatures) > 5000:
            self.seen_signatures.clear()

        self.received_count += 1
        if topic == self.adv_topic:
            self.on_valid_advertisement(payload)
        return {"accepted": True, "payload": payload}
