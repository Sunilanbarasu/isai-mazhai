from pathlib import Path
import re

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

# Remove mobile OTP state
s, n1 = re.subn(
    r" const \[phone,setPhone\]=useState\(''\),\[otp,setOtp\]=useState\(''\),\[otpSent,setOtpSent\]=useState\(false\);\r?\n",
    "",
    s
)

# Remove mobile OTP functions
s, n2 = re.subn(
    r" async function sendPhoneOtp\(\)\s*\{.*?\n async function resetPassword",
    "\n async function resetPassword",
    s,
    count=1,
    flags=re.S
)

# Remove mobile OTP login UI, preserving Google and email login
s, n3 = re.subn(
    r"\n  <h3>Sign in with mobile</h3>.*?\n  \}\n </section>",
    "\n </section>",
    s,
    count=1,
    flags=re.S
)

if (n1, n2, n3) != (1, 1, 1):
    print("Cleanup stopped: expected code sections were not all found.")
    print("Matches:", n1, n2, n3)
    raise SystemExit(1)

p.write_text(s, encoding="utf-8")
print("Mobile OTP removed successfully.")
print("Google and email login preserved.")
