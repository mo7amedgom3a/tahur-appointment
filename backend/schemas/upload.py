from pydantic import BaseModel

class UploadResponse(BaseModel):
    file_url: str
    file_name: str
    file_size: str
