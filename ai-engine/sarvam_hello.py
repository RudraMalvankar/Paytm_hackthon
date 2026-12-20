import os
from pathlib import Path
from sarvamai import SarvamAI

if "SARVAM_API_KEY" not in os.environ:
    env_path = Path(__file__).resolve().parents[1] / ".env"
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith("SARVAM_API_KEY="):
                os.environ["SARVAM_API_KEY"] = line.split("=", 1)[1].strip()
                break

client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"])
response = client.chat.completions(
    model="sarvam-105b",
    messages=[
        {"role": "user", "content": "Say hello to a Pune kirana merchant in 1 short Hindi sentence."}
    ],
)
print(response.choices[0].message.content)
