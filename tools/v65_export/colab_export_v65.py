# V6.5 growth network -> ONNX for Growth Lab (M3).
# Paste this whole file into ONE Colab cell (a CPU runtime is enough, no GPU needed) and run it.
# It asks you to upload v65_export_pack.zip (model.py, export_onnx.py, best.pt, config.json),
# exports v6_5.onnx, checks it gives the same output as PyTorch, and downloads it.
# Nothing is saved to Google Drive.

import subprocess, sys, os, json, zipfile
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "onnx", "onnxruntime"], check=True)

from google.colab import files
os.makedirs("/content/v65", exist_ok=True)
os.chdir("/content/v65")
up = files.upload()                                   # pick v65_export_pack.zip
zipfile.ZipFile(next(iter(up))).extractall(".")

cfg = json.load(open("config.json"))
assert cfg.get("n_params", 0) == 0 and cfg["width"] == 48, cfg   # V6.5 = images only, width 48

# 1. export (the same script used for V6.2 / V6.4): inputs fill + prev, output logits
subprocess.run([sys.executable, "export_onnx.py", "best.pt", "v6_5.onnx"], check=True)

# 2. check ONNX == PyTorch on a real-looking input (a filled disc, grown one step)
import numpy as np, torch, onnxruntime as ort
from model import GrowNet
net = GrowNet(n_params=0, width=48); net.load_state_dict(torch.load("best.pt", map_location="cpu")); net.eval()
yy, xx = np.mgrid[:256, :256]
fill = ((xx - 128) ** 2 + (yy - 128) ** 2 < 30 ** 2).astype(np.float32)[None, None]
prev = ((xx - 128) ** 2 + (yy - 128) ** 2 < 28 ** 2).astype(np.float32)[None, None]
with torch.no_grad():
    ref = net(torch.from_numpy(fill), torch.from_numpy(prev)).numpy()
out = ort.InferenceSession("v6_5.onnx").run(None, {"fill": fill, "prev": prev})[0]
diff = float(np.abs(out - ref).max())
agree = float(((out > 0) == (ref > 0)).mean())
print(f"max |onnx - torch| = {diff:.2e}   pixels that agree = {agree:.4%}")
assert agree > 0.999, "ONNX does not match PyTorch, do not use this file"

# 3. the metadata the site reads, then download both files
json.dump({"label": "V6.5 growth network (images only, width 48)", "onnx": "v6_5.onnx",
           "iters_per_step": 16, "n_params": 0, "size": 256, "window": 36,
           "inputs": ["fill", "prev"], "output": "logits"}, open("model_v65.json", "w"), indent=1)
print("size:", round(os.path.getsize("v6_5.onnx") / 1e6, 1), "MB")
files.download("v6_5.onnx")
files.download("model_v65.json")
