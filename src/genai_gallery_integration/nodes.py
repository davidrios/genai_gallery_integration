import requests
import io
import numpy as np
from PIL import Image
from inspect import cleandoc

class SaveToGenAI:
    """
    Saves images to the GenAI Gallery backend via API.
    """
    def __init__(self):
        pass

    @classmethod
    def INPUT_TYPES(s):
        return {
            "required": {
                "images": ("IMAGE", ),
                "server_address": ("STRING", {"default": "http://localhost:8000", "multiline": False}),
                "filename_prefix": ("STRING", {"default": "comfyui", "multiline": False}),
            },
            "hidden": {"prompt": "PROMPT", "extra_pnginfo": "EXTRA_PNGINFO"},
        }

    RETURN_TYPES = ()
    OUTPUT_NODE = True

    FUNCTION = "save_images"
    CATEGORY = "GenAI Gallery"

    def save_images(self, images, server_address, filename_prefix, prompt=None, extra_pnginfo=None):
        import json
        from PIL.PngImagePlugin import PngInfo

        url = f"{server_address.rstrip('/')}/api/upload"
        files_to_send = []
        
        try:
            # Prepare metadata
            metadata = PngInfo()
            if prompt is not None:
                metadata.add_text("prompt", json.dumps(prompt))
            if extra_pnginfo is not None:
                for x in extra_pnginfo:
                    metadata.add_text(x, json.dumps(extra_pnginfo[x]))

            # multiple images in batch
            for idx, image in enumerate(images):
                # image is a tensor [H, W, C]
                i = 255. * image.cpu().numpy()
                img = Image.fromarray(np.clip(i, 0, 255).astype(np.uint8))
                
                # Save to buffer
                buf = io.BytesIO()
                img.save(buf, format='PNG', pnginfo=metadata)
                buf.seek(0)
                
                # Tuple for requests: (filename, fileobj, content_type)
                files_to_send.append(('files', (f'image_{idx}.png', buf, 'image/png')))
            
            data = {'filename_prefix': filename_prefix}
            response = requests.post(url, files=files_to_send, data=data)
            response.raise_for_status()
            
            uploaded_images = response.json()
            preview_results = []
            
            for img_data in uploaded_images:
                # img_data is schemas.Image -> {id, path, created_at, ...}
                base_addr = server_address.rstrip('/')
                # image path is relative to images dir, served at /images/
                image_url = f"{base_addr}/images/{img_data['path']}"
                
                preview_results.append({
                    "filename": image_url,
                    "subfolder": "",
                    "type": "url"
                })
            
            print(f"GenAI Gallery: Uploaded {len(images)} images to {url}")
            return {"ui": {"genai_previews": preview_results}}
            
        except Exception as e:
            print(f"GenAI Gallery Error: {e}")
            return ()


class LoadFromGenAI:
    """
    Loads an image from the GenAI Gallery backend.
    """
    def __init__(self):
        pass

    @classmethod
    def INPUT_TYPES(s):
        return {
            "required": {
                "server_address": ("STRING", {"default": "http://localhost:8000", "multiline": False}),
                "search_query": ("STRING", {"default": "", "multiline": False}),
            },
            "optional": {
                "selected_image": ("STRING", {"default": "", "multiline": False}), # Hidden/Widget driven
            }
        }

    RETURN_TYPES = ("IMAGE", )
    FUNCTION = "load_image"
    CATEGORY = "GenAI Gallery"

    def load_image(self, server_address, search_query, selected_image=""):
        if not selected_image:
            print("GenAI Gallery: No image selected.")
            return (np.zeros((1, 1, 3), dtype=np.float32)[None,], )

        import torch
        
        base_addr = server_address.rstrip('/')
        if selected_image.startswith("http"):
             url = selected_image
        else:
             url = f"{base_addr}/images/{selected_image}"

        try:
            print(f"GenAI Gallery: Loading {url}")
            response = requests.get(url)
            response.raise_for_status()
            
            img = Image.open(io.BytesIO(response.content))
            img = img.convert("RGB")
            i = np.array(img).astype(np.float32) / 255.0
            image_tensor = torch.from_numpy(i)[None,]
            
            return (image_tensor, )

        except Exception as e:
            print(f"GenAI Gallery Load Error: {e}")
            return (np.zeros((1, 1, 3), dtype=np.float32)[None,], )

# A dictionary that contains all nodes you want to export with their names
NODE_CLASS_MAPPINGS = {
    "SaveToGenAI": SaveToGenAI,
    "LoadFromGenAI": LoadFromGenAI
}

# A dictionary that contains the friendly/humanly readable titles for the nodes
NODE_DISPLAY_NAME_MAPPINGS = {
    "SaveToGenAI": "Save to GenAI Gallery",
    "LoadFromGenAI": "Load from GenAI Gallery"
}
