const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json(
      { error: "Method not allowed" },
      { status: 405, headers: corsHeaders }
    );
  }

  try {
    const apiKey = Deno.env.get("YOUTUBE_API_KEY");

    if (!apiKey) {
      return Response.json(
        { error: "YouTube API key is not configured on the server." },
        { status: 500, headers: corsHeaders }
      );
    }

    const body = await req.json();
    const query = String(body.query || "").trim();
    const searchType =
      body.type === "playlist" || body.searchType === "playlist"
        ? "playlist"
        : "video";
    const allowedLangs = new Set(["ta", "te", "hi", "ml", "kn", "en"]);
    const relLangRaw = String(body.relevanceLanguage || "").trim().toLowerCase();
    const relevanceLanguage = allowedLangs.has(relLangRaw) ? relLangRaw : "ta";
    const maxResults = Math.min(
      Math.max(Number(body.maxResults) || 20, 1),
      25
    );

    if (!query) {
      return Response.json(
        { error: "Please enter a song, movie or singer name." },
        { status: 400, headers: corsHeaders }
      );
    }

    const params = new URLSearchParams({
      part: "snippet",
      q: query,
      type: searchType,
      maxResults: String(maxResults),
      regionCode: "IN",
      relevanceLanguage,
      key: apiKey,
    });

    if (searchType === "video") {
      params.set("videoEmbeddable", "true");
      params.set("videoSyndicated", "true");
    }

    const response = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${params.toString()}`
    );

    const data = await response.json();

    if (!response.ok) {
      const message =
        data?.error?.message || "YouTube search request failed.";

      console.error("YouTube API error:", response.status, message);

      return Response.json(
        {
          error: message,
          status: response.status,
        },
        { status: 502, headers: corsHeaders }
      );
    }

    if (searchType === "playlist") {
      const playlists = (data.items || [])
        .filter((item: any) => item.id?.playlistId)
        .map((item: any) => ({
          playlistId: item.id.playlistId,
          title: item.snippet?.title || "Untitled playlist",
          description: item.snippet?.description || "",
          channelTitle: item.snippet?.channelTitle || "",
          publishedAt: item.snippet?.publishedAt || "",
          thumbnail:
            item.snippet?.thumbnails?.high?.url ||
            item.snippet?.thumbnails?.medium?.url ||
            item.snippet?.thumbnails?.default?.url ||
            "",
          watchUrl: `https://www.youtube.com/playlist?list=${item.id.playlistId}`,
          embedUrl: `https://www.youtube.com/embed/videoseries?list=${item.id.playlistId}`,
        }));

      return Response.json(
        {
          success: true,
          query,
          totalResults: data.pageInfo?.totalResults || 0,
          nextPageToken: data.nextPageToken || null,
          playlists,
        },
        { headers: corsHeaders }
      );
    }

    const rawVideos = (data.items || []).filter((item: any) => item.id?.videoId);
    const durationMap = new Map<string, number>();

    if (rawVideos.length > 0) {
      try {
        const ids = rawVideos.map((item: any) => item.id.videoId).join(",");
        const detailParams = new URLSearchParams({
          part: "contentDetails",
          id: ids,
          key: apiKey,
        });
        const detailRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?${detailParams.toString()}`
        );
        if (detailRes.ok) {
          const detailData = await detailRes.json();
          for (const v of detailData.items || []) {
            const iso = String(v.contentDetails?.duration || "");
            const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
            if (match) {
              const hrs = Number(match[1] || 0);
              const mins = Number(match[2] || 0);
              const secs = Number(match[3] || 0);
              durationMap.set(v.id, hrs * 3600 + mins * 60 + secs);
            }
          }
        }
      } catch (detailErr) {
        console.warn("YouTube duration lookup skipped:", detailErr);
      }
    }

    const videos = rawVideos.map((item: any) => {
      const videoId = item.id.videoId;
      return {
        videoId,
        title: item.snippet?.title || "Unknown title",
        description: item.snippet?.description || "",
        channelTitle: item.snippet?.channelTitle || "",
        publishedAt: item.snippet?.publishedAt || "",
        durationSeconds: durationMap.get(videoId) || 0,
        thumbnail:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          "",
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
        embedUrl: `https://www.youtube.com/embed/${videoId}`,
      };
    });

    return Response.json(
      {
        success: true,
        query,
        totalResults: data.pageInfo?.totalResults || 0,
        nextPageToken: data.nextPageToken || null,
        videos,
      },
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("YouTube search function error:", error);

    return Response.json(
      { error: "Unable to search YouTube right now. Please try again." },
      { status: 500, headers: corsHeaders }
    );
  }
});
