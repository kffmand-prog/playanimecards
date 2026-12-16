ANIME CARD ARENA — PLAYANIMECARDS RENDER DEPLOYMENT

FILES
- index.html
- server.js
- package.json
- README.txt

RENDER SETTINGS
Runtime: Node
Build command: npm install
Start command: npm start
Health check path: /health

CUSTOM RENDER URL
To use https://playanimecards.onrender.com, the Render service itself must be named playanimecards (or its onrender.com subdomain changed in the Render service settings). In Render: open the service settings and change the service name/subdomain to playanimecards, if available. If the name is already taken, Render will not allow it. Changing the GitHub repository name alone does not change the public URL.

DEPLOY
1. Upload all four files in this package to the connected GitHub repository (replace the old files).
2. In Render, open the existing Web Service connected to that repository.
3. Confirm Build Command is npm install and Start Command is npm start.
4. Deploy the latest commit.
5. Test https://YOUR-SERVICE.onrender.com/health; it should return {"ok":true,"service":"playanimecards"}.
6. Open the same game URL on multiple devices. All connected players are shown in the shared online lobby.

MATCHMAKING / CURRENT LIMITS
- 1v1 pairs two queued players; FFA groups up to eight queued players when at least two are waiting.
- On match, players are moved out of the queue and the game switches to the battle screen.
- The shared lobby synchronizes player positions and appearance.
- This update does not yet synchronize battle movement, attacks, HP, or win/loss state between players; combat is still local. A true live PvP battle needs server-authoritative combat state.
- Render free instances may sleep when idle; the first connection after sleep can take time.
