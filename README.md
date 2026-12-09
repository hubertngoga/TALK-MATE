# Talk Mate — website starter

A responsive English-speaking community website prototype for a worldwide audience.

## What works in this preview
- Responsive landing page
- Conversation room cards and level filters
- Room preview dialogs
- Rotating conversation prompts
- Sign-in preview dialog

## What is not connected yet
This is a frontend prototype. It does **not** yet provide real user accounts, live voice rooms, real-time text chat, moderation, or persistent data. The room cards are examples, not actual live rooms. No personal information is collected.

## Run locally
Open `index.html` in a browser, or serve this folder with any static web server.

## Free deployment path
1. Create a GitHub repository named `talk-mate`.
2. Upload the contents of this folder.
3. In Cloudflare, create a Pages project and connect the GitHub repository.
4. For this plain HTML/CSS/JS project, use the repository root as the build output directory; no build command is needed.
5. Deploy and test the public URL.

## Next development stage
1. Add Supabase Auth and a database for profiles and room membership.
2. Add LiveKit or another WebRTC service for live audio rooms. Check its current free-tier limits before launch.
3. Add reporting, blocking, room host controls, and community guidelines before opening public voice rooms.
4. Add rate limits and basic spam protection.

## Project direction
- Product name: Talk Mate
- Audience: worldwide
- Main language: English
- Primary goal: help people practise spoken English and build confidence.
