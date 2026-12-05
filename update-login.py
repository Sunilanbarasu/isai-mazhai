from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

# Add mobile and Google login state
old = "const [session,setSession]=useState(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[authMode,setAuthMode]=useState('signin'),[notice,setNotice]=useState('');"

new = old + "\n const [phone,setPhone]=useState(''),[otp,setOtp]=useState(''),[otpSent,setOtpSent]=useState(false);"

if old not in s:
    raise SystemExit("Authentication state not found. No changes made.")

s = s.replace(old, new, 1)

# Add authentication functions
marker = " async function resetPassword(){"

functions = """
 async function googleSignIn(){
  setNotice('');
  if(!supabase)return;
  setBusy(true);
  const {error}=await supabase.auth.signInWithOAuth({
   provider:'google',
   options:{redirectTo:window.location.origin}
  });
  if(error){setNotice(error.message);setBusy(false)}
 }

 async function sendPhoneOtp(){
  if(!/^\\\\+[1-9]\\\\d{7,14}$/.test(phone.trim())){
   setNotice('Enter number with country code, e.g. +919876543210');
   return;
  }
  setBusy(true);
  setNotice('');
  const {error}=await supabase.auth.signInWithOtp({
   phone:phone.trim(),
   options:{shouldCreateUser:true}
  });
  setBusy(false);
  if(error)setNotice(error.message);
  else{setOtpSent(true);setNotice('OTP sent to your mobile.')}
 }

 async function verifyPhoneOtp(){
  setBusy(true);
  setNotice('');
  const {error}=await supabase.auth.verifyOtp({
   phone:phone.trim(),
   token:otp.trim(),
   type:'sms'
  });
  setBusy(false);
  if(error)setNotice(error.message);
  else setNotice('Phone verified. Signing in...');
 }
"""

if marker not in s:
    raise SystemExit("Reset password function not found. No changes made.")

s = s.replace(marker, functions + marker, 1)

# Replace login screen
start = s.find('if(!session)return <main className="auth">')
end = s.find('\n return <div className="app">', start)

if start < 0 or end < 0:
    raise SystemExit("Login screen not found. No changes made.")

ui = """
if(!session)return <main className="auth">
 <div className="brand"><Music2/><h1>Isai Mazhai</h1><p>இசை மழை · Your music, everywhere</p></div>

 <section className="auth-options">
  <h2>Welcome to Isai Mazhai</h2>
  <button type="button" className="primary" disabled={busy} onClick={googleSignIn}>Continue with Google</button>

  <h3>Sign in with mobile</h3>
  <label>Mobile number
   <input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+919876543210"/>
  </label>

  {!otpSent
   ? <button type="button" disabled={busy} onClick={sendPhoneOtp}>Send OTP</button>
   : <>
      <label>Enter OTP
       <input value={otp} onChange={e=>setOtp(e.target.value)} inputMode="numeric" placeholder="Enter OTP"/>
      </label>
      <button type="button" className="primary" disabled={busy} onClick={verifyPhoneOtp}>Verify OTP and sign in</button>
      <button type="button" onClick={()=>{setOtpSent(false);setOtp('')}}>Change number</button>
     </>
  }
 </section>

 <h3>Email sign in</h3>
 <form onSubmit={auth}>
  <h2>{authMode==='signup'?'Create your account':'Email and password'}</h2>
  <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email"/></label>
  <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={authMode==='signup'?'new-password':'current-password'}/></label>
  <button className="primary" disabled={busy}>{busy?'Please wait...':authMode==='signup'?'Create account':'Sign in'}</button>
  <div className="authlinks">
   <button type="button" onClick={()=>setAuthMode(authMode==='signup'?'signin':'signup')}>{authMode==='signup'?'Already have an account? Sign in':'Create an account'}</button>
   <button type="button" onClick={resetPassword}>Forgot password?</button>
  </div>
 </form>
 {notice&&<p className="notice">{notice}</p>}
</main>;
"""

s = s[:start] + ui + s[end:]

p.write_text(s, encoding="utf-8")
print("Login screen updated successfully.")