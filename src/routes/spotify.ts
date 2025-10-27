import express, { Request, Response } from "express";
import SpotifyWebApi from "spotify-web-api-node";
import { createSpotifyApi } from "../utils/spotifyClient";

const router = express.Router();

// ------------------- SCOPES -------------------
const SCOPES = [
  "user-top-read",
  "user-read-playback-state",
  "user-read-currently-playing",
  "user-modify-playback-state"
].join(" ");

// ------------------- ROOT -------------------
router.get("/", (_req: Request, res: Response) => {
  res.json({
    message: "Spotify API Integration",
    endpoints: {
      auth: "/spotify/auth",
      callback: "/spotify/callback",
      top: "/spotify/top",
      now: "/spotify/now",
      play: "/spotify/play (POST { trackId })",
      stop: "/spotify/stop (POST)",
      logout: "/spotify/logout"
    },
    usage: "Call /spotify/auth first to authenticate."
  });
});

// ------------------- AUTH -------------------
router.get("/auth", (_req: Request, res: Response) => {
  const spotifyApi = createSpotifyApi();
  const authorizeURL = spotifyApi.createAuthorizeURL(SCOPES.split(" "), "state-123", true);
  res.redirect(authorizeURL);
});

// ------------------- CALLBACK -------------------
router.get("/callback", async (req: Request, res: Response) => {
  const { code, error } = req.query;
  if (error) return res.status(400).json({ error });
  if (!code) return res.status(400).json({ error: "Missing code" });

  const spotifyApi = createSpotifyApi();
  try {
    const data = await spotifyApi.authorizationCodeGrant(code as string);
    const accessToken = data.body.access_token;
    const refreshToken = data.body.refresh_token;
    const expiresIn = data.body.expires_in;

    req.session.accessToken = accessToken;
    req.session.refreshToken = refreshToken;
    req.session.tokenExpiresAt = Date.now() + expiresIn * 1000;

    res.json({ ok: true, message: "Authenticated successfully." });
  } catch (err: any) {
    console.error("Spotify Auth Error:", err);
    res.status(500).json({ error: "Token exchange failed", details: err.message });
  }
});

// ------------------- HELPER -------------------
async function ensureSpotifyApi(req: Request): Promise<SpotifyWebApi> {
  if (!req.session.accessToken) throw new Error("not_authenticated");

  const spotifyApi = createSpotifyApi();
  spotifyApi.setAccessToken(req.session.accessToken);
  if (req.session.refreshToken) spotifyApi.setRefreshToken(req.session.refreshToken);

  const expiresAt = req.session.tokenExpiresAt || 0;

  if (Date.now() > expiresAt - 60 * 1000) {
    const data = await spotifyApi.refreshAccessToken();
    const newAccessToken = data.body.access_token;
    const newExpiresIn = data.body.expires_in;

    req.session.accessToken = newAccessToken;
    req.session.tokenExpiresAt = Date.now() + newExpiresIn * 1000;
    spotifyApi.setAccessToken(newAccessToken);
  }

  return spotifyApi;
}

// ------------------- TOP TRACKS -------------------
router.get("/top", async (req: Request, res: Response) => {
  try {
    const spotifyApi = await ensureSpotifyApi(req);
    const data = await spotifyApi.getMyTopTracks({ limit: 10 });

    const items = data.body.items
      .filter((t: any) => t.type === "track")
      .map((t: any) => ({
        id: t.id,
        uri: t.uri,
        name: t.name,
        artists: t.artists.map((a: any) => a.name),
        album: { name: t.album.name, images: t.album.images }
      }));

    res.json({ top_tracks: items });
  } catch (err: any) {
    if (err.message === "not_authenticated")
      return res.status(401).json({ error: "User not authenticated. Call /spotify/auth first." });
    console.error("Top Tracks Error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ------------------- NOW PLAYING -------------------
router.get("/now", async (req: Request, res: Response) => {
  try {
    const spotifyApi = await ensureSpotifyApi(req);
    const data = await spotifyApi.getMyCurrentPlayingTrack();

    if (!data.body?.item)
      return res.json({ now_playing: null, message: "No song currently playing." });

    const item = data.body.item;

    // Type guard: only process if item.type === "track"
    if (item.type !== "track") {
      return res.json({ now_playing: null, message: "Currently playing item is not a track." });
    }

    res.json({
      now_playing: {
        id: item.id,
        name: item.name,
        artists: item.artists.map((a: any) => a.name),
        album: { name: item.album.name, images: item.album.images },
        progress_ms: data.body.progress_ms,
        is_playing: data.body.is_playing
      }
    });
  } catch (err: any) {
    console.error("Now Playing Error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ------------------- PLAY TRACK -------------------
router.post("/play", async (req: Request, res: Response) => {
  try {
    const { trackId } = req.body;
    if (!trackId) return res.status(400).json({ error: "Missing trackId" });

    const spotifyApi = await ensureSpotifyApi(req);
    await spotifyApi.play({ uris: [`spotify:track:${trackId}`] });

    res.json({ ok: true, playing: trackId });
  } catch (err: any) {
    console.error("Play Track Error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ------------------- STOP TRACK -------------------
router.post("/stop", async (req: Request, res: Response) => {
  try {
    const spotifyApi = await ensureSpotifyApi(req);
    await spotifyApi.pause();
    res.json({ ok: true, paused: true });
  } catch (err: any) {
    console.error("Pause Error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ------------------- LOGOUT -------------------
router.post("/logout", (req: Request, res: Response) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: "Failed to destroy session" });
    res.json({ ok: true, message: "Logged out successfully." });
  });
});

export default router;
