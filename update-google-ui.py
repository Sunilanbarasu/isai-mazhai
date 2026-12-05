from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

start = s.find('if(!session)return <main className="auth">')
end = s.find('\n return <div className="app">', start)

if start == -1 or end == -1:
    print("Could not find login section. No changes made.")
    raise SystemExit(1)

# Preserve the old email login form, but keep it hidden.
email_start = s.find(' <h3>Email sign in</h3>', start, end)
email_end = s.find(' </form>', email_start, end) if email_start != -1 else -1

if email_start == -1 or email_end == -1:
    print("Could not locate email form. No changes made.")
    raise SystemExit(1)

email_block = s[email_start:email_end + len(' </form>')]

backup = Path("src/main.jsx.google-ui-backup")
backup.write_text(s, encoding="utf-8")

new_login = '''
if(!session)return (
 <main className="auth-page">
  <div className="auth-glow glow-one"></div>
  <div className="auth-glow glow-two"></div>
  <div className="rain-decoration rain-one">♪</div>
  <div className="rain-decoration rain-two">♫</div>
  <div className="rain-decoration rain-three">♪</div>

  <section className="auth-card">
   <div className="auth-logo">
    <div className="auth-logo-icon"><Music2 size={28}/></div>
    <div><span>ISAI</span> <b>MAZHAI</b><small>YOUR PERSONAL MUSIC CLOUD</small></div>
   </div>

   <div className="auth-art">
    <div className="art-circle circle-one"></div>
    <div className="art-circle circle-two"></div>
    <div className="art-note">♫</div>
    <div className="art-wave"></div>
    <div className="art-wave wave-two"></div>
   </div>

   <p className="auth-eyebrow">WELCOME TO YOUR MUSIC WORLD</p>
   <h1>Every song.<br/><span>Every emotion.</span></h1>
   <p className="auth-description">
    Your music, your memories, your space.
    Listen to your favourite songs wherever life takes you.
   </p>

   <button type="button" className="google-login" disabled={busy} onClick={googleSignIn}>
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
     <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
     <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.63 5.92c4.45-4.12 7.14-10.18 7.14-17.57z"/>
     <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.93 7.56 2.56 10.78l7.97-6.19z"/>
     <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.88l-7.63-5.92c-2.12 1.42-4.83 2.27-8.27 2.27-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
    <span>{busy ? 'Connecting...' : 'Continue with Google'}</span>
   </button>

   {notice && <p className="notice">{notice}</p>}

   <div className="auth-divider"><span>SECURE SIGN IN</span></div>
   <p className="auth-bottom">Your personal collection, safely stored in the cloud.</p>
  </section>

  <footer className="auth-footer">இசை மழை · MADE FOR THE LOVE OF MUSIC</footer>

  {false && (
   <div className="email-login-hidden">
''' + email_block + '''
   </div>
  )}
 </main>
);
'''

s = s[:start] + new_login + s[end:]
p.write_text(s, encoding="utf-8")

print("Professional Google-only login screen added.")
print("Email login form preserved but hidden.")
print("Google authentication and music library preserved.")
print("Backup: src/main.jsx.google-ui-backup")
