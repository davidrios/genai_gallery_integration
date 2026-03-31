import requests
import io
import numpy as np
from PIL import Image
from .server import load_servers, get_server


class SaveToGenAI:
    """
    Saves images to the GenAI Gallery backend via API.
    """
    def __init__(self):
        pass

    @classmethod
    def INPUT_TYPES(s):
        servers = load_servers()
        names = [srv["name"] for srv in servers] or ["(no servers configured)"]
        return {
            "required": {
                "images": ("IMAGE", ),
                "server": (names, ),
                "filename_prefix": ("STRING", {"default": "comfyui", "multiline": False}),
            },
            "hidden": {"prompt": "PROMPT", "extra_pnginfo": "EXTRA_PNGINFO"},
        }

    RETURN_TYPES = ()
    OUTPUT_NODE = True

    FUNCTION = "save_images"
    CATEGORY = "GenAI Gallery"

    def save_images(self, images, server, filename_prefix, prompt=None, extra_pnginfo=None):
        import json
        from PIL.PngImagePlugin import PngInfo

        srv = get_server(server)
        url = f"{srv['host'].rstrip('/')}/api/upload"
        headers = {"Authorization": f"Bearer {srv['api_key']}"} if srv.get("api_key") else {}

        files_to_send = []

        try:
            metadata = PngInfo()
            if prompt is not None:
                metadata.add_text("prompt", json.dumps(prompt))
            if extra_pnginfo is not None:
                for x in extra_pnginfo:
                    metadata.add_text(x, json.dumps(extra_pnginfo[x]))

            for idx, image in enumerate(images):
                i = 255. * image.cpu().numpy()
                img = Image.fromarray(np.clip(i, 0, 255).astype(np.uint8))

                buf = io.BytesIO()
                img.save(buf, format='PNG', pnginfo=metadata)
                buf.seek(0)

                files_to_send.append(('files', (f'image_{idx}.png', buf, 'image/png')))

            data = {'filename_prefix': filename_prefix}
            response = requests.post(url, files=files_to_send, data=data, headers=headers)
            response.raise_for_status()

            uploaded_images = response.json()
            preview_results = []

            for img_data in uploaded_images:
                image_url = f"{srv['host'].rstrip('/')}{img_data['path']}"
                preview_results.append({
                    "filename": image_url,
                    "subfolder": "",
                    "type": "url"
                })

            print(f"GenAI Gallery: Uploaded {len(images)} images to {url}")
            return {"ui": {"genai_previews": preview_results}}

        except requests.exceptions.HTTPError as e:
            raise Exception(f"GenAI Gallery Request Error: {e}\n{e.response.text}")

        except Exception as e:
            raise Exception(f"GenAI Gallery Error: {e}")


class LoadFromGenAI:
    """
    Loads an image from the GenAI Gallery backend.
    """
    def __init__(self):
        pass

    @classmethod
    def INPUT_TYPES(s):
        servers = load_servers()
        names = [srv["name"] for srv in servers] or ["(no servers configured)"]
        return {
            "required": {
                "server": (names, ),
                "search_query": ("STRING", {"default": "", "multiline": False}),
            },
            "optional": {
                "selected_image": ("STRING", {"default": "", "multiline": False}),
            }
        }

    RETURN_TYPES = ("IMAGE", )
    FUNCTION = "load_image"
    CATEGORY = "GenAI Gallery"

    def load_image(self, server, search_query, selected_image=""):
        import torch

        if not selected_image:
            raise Exception("GenAI Gallery: No image selected.")

        srv = get_server(server)
        headers = {"Authorization": f"Bearer {srv['api_key']}"} if srv.get("api_key") else {}

        base_addr = srv["host"].rstrip("/")
        url = selected_image if selected_image.startswith("http") else f"{base_addr}{selected_image}"

        try:
            print(f"GenAI Gallery: Loading {url}")
            response = requests.get(url, headers=headers)
            response.raise_for_status()

            img = Image.open(io.BytesIO(response.content))
            img = img.convert("RGB")
            i = np.array(img).astype(np.float32) / 255.0
            image_tensor = torch.from_numpy(i)[None,]

            return (image_tensor, )

        except Exception as e:
            raise Exception(f"GenAI Gallery Load Error: {e}")


NODE_CLASS_MAPPINGS = {
    "SaveToGenAIGallery": SaveToGenAI,
    "LoadFromGenAIGallery": LoadFromGenAI
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "SaveToGenAIGallery": "Save to GenAI Gallery",
    "LoadFromGenAIGallery": "Load from GenAI Gallery"
}
