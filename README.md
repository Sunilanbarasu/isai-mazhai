# Isai Mazhai (இசை மழை)

React + Vite PWA music library using Supabase Email/Password Auth, Postgres tables, and a private `music` Storage bucket.

## Requirements
- Node.js 20.19+ or 22.12+
- A Supabase project with the `folders`, `songs`, `playlists` tables and private `music` bucket configured.
- Supabase Email provider enabled; Phone provider is not required.

## Configure
1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` to the Supabase Project URL.
3. Set `VITE_SUPABASE_ANON_KEY` to the Supabase publishable key (never use a service-role/secret key in a browser app).
4. Ensure Supabase Auth Site URL and Redirect URLs include your local URL (`http://localhost:5173`) and deployed Vercel URL.

## Run locally (PowerShell)
```powershell
npm install
Copy-Item .env.example .env.local
notepad .env.local
npm run dev
```
Open the URL printed by Vite, normally http://localhost:5173.

## Production build
```powershell
npm run build
npm run preview
```
Vercel settings: Framework Preset `Vite`, Build Command `npm run build`, Output Directory `dist`. Add the same two VITE_ variables in Vercel Project Settings → Environment Variables, then redeploy.

## Current implemented scope
- Email/password sign up and sign in, sign out, password reset request.
- Upload individual audio files and ZIP archives (MP3, M4A, AAC, WAV, FLAC, OGG, OPUS) to the private `music` bucket.
- Cloud song list, signed-URL playback, favourites, delete, create folders, create playlist records, and search.
- Installable PWA shell.

## Important limitations / launch checks
- This is a source project, not a deployed app. Test `npm install` and `npm run build` locally before deploying.
- Supabase default email delivery is restricted; configure custom SMTP before public launch and test confirmation/reset links.
- Existing schema uses `song_ids` arrays for playlists; this UI creates playlist records but does not yet provide add/remove-song membership controls.
- Folder creation is implemented; moving songs between folders and folder rename/delete are not implemented in this build.
- Browser audio playback and PWA shell are implemented, but reliable background playback and complete offline audio caching are not guaranteed.
- Supabase project global upload-size limit can be lower than the bucket's 250 MB setting. ZIP import uploads extracted audio files individually; each file must respect the project limit.
- Storage policies must permit authenticated users to access only objects under their own user UUID prefix. Do not make the bucket public.
