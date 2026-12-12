// To enable ads: set VITE_ADS_ENABLED=true in Vercel env vars and redeploy.
export const ADS_ENABLED = import.meta.env.VITE_ADS_ENABLED === 'true';

export const AD_SCRIPT_URLS = {
  popunder: 'https://abscloud.org/1/72b4560bc78fb6eb6689f61b5bee3786',
  socialBar: 'https://bauval.org/14/f6d0bc57c54077b5f7151a702b2fd3e4',
  monetag: {
    src: 'https://quge5.com/88/tag.min.js',
    dataZone: '321774'
  }
};
