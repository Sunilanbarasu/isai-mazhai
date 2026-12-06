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
      type: "video",
      maxResults: String(maxResults),
      regionCode: "IN",
      relevanceLanguage: "ta",
      videoEmbeddable: "true",
      videoSyndicated: "true",
      key: apiKey,
    });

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

    const videos = (data.items || [])
      .filter((item: any) => item.id?.videoId)
      .map((item: any) => ({
        videoId: item.id.videoId,
        title: item.snippet?.title || "Unknown title",
        description: item.snippet?.description || "",
        channelTitle: item.snippet?.channelTitle || "",
        publishedAt: item.snippet?.publishedAt || "",
        thumbnail:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          "",
        watchUrl: `https://www.youtube.com/watch?v=${item.id.videoId}`,
        embedUrl: `https://www.youtube.com/embed/${item.id.videoId}`,
      }));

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
