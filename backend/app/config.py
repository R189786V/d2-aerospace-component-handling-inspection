from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    station_name: str = "D2-BAY-01"
    operating_mode: str = "DEMO"
    database_url: str = "postgresql+psycopg2://d2_user:change_me@localhost:5432/d2_inspection"
    jwt_secret: str = ""
    mqtt_host: str = "localhost"
    mqtt_port: int = 61613
    mqtt_username: str = ""
    mqtt_password: str = ""
    mqtt_gateway_id: str = "d2-gao217030-01"
    mqtt_topic_advertisement: str = "d2/217030/advertisement"
    mqtt_topic_action_response: str = "d2/217030/action-response"
    mqtt_topic_beacon_command: str = "d2/217030/beacon-command"
    serial_port: str = "COM3"
    serial_baud: int = 115200
    heartbeat_interval_sec: float = 1.0
    heartbeat_timeout_sec: float = 5.0
    impact_threshold: float = 0.80
    normal_threshold: float = 0.90
    gemini_api_key: str = ""
    image_storage_dir: str = "./storage/visual_inspections"

    model_config = {"env_prefix": "D2_", "extra": "ignore"}


settings = Settings()
