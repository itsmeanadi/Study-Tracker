# StudyOS

StudyOS is an IITM BS degree planner built with React, Express, Node.js, and MongoDB. It includes the original 144-topic syllabus, daily plans and backlogs, recurring targets, completion charts, study sessions, weekly goals, and V4/V5 JSON backup support. The owner can invite friends to create private trackers on the same deployment.

## Daily targets and Friends

- **Add target** defaults to 30 minutes every day. Choose **Selected weekdays** to pick the days, or **Once** for a one-off target. Recurring targets can have an end date, and **Manage daily targets** can stop a schedule early.
- Use **Start tomorrow’s tasks** in today’s plan to bring forward selected tasks. Each task keeps its due date, and an early finish is credited on the day you complete it.
- Unfinished targets carry forward in **Backlog**. Use **Move to…** to schedule a single occurrence for a later day while keeping its original due date. Other occurrences keep their dates. Use **Skip** to clear an item.
- **Content completion** shows completed syllabus topics and daily checkmarks. The roadmap also charts syllabus completion across planned weeks. Open **Study history** on a roadmap topic to see its sessions, total minutes, recent notes, and evidence.
- In **Friends**, the owner creates a separate login code for each friend and can revoke access. Send the code privately to the intended person. It works as that person's password, and the app displays it only when created. A friend can enable progress sharing to show course completion and copyable tasks to the signed-in group. Sharing starts off, and private study records remain in that friend's tracker.

## Run locally

1. Install Node.js 24 and create a MongoDB database or Atlas cluster.
2. Copy `.env.example` to `.env`. Set `MONGODB_URI` and choose a sign-in password for the owner in `STUDYOS_PASSWORD`.
3. Run `npm ci`, then `npm run dev`. Open http://127.0.0.1:5173 and sign in with the tracker password.
4. To verify the project, run `npm test` and `npm run build`. To serve the build locally, run `npm start`.

`MONGODB_DB` defaults to `studyos`. The tracker stores one plan in the `trackers` collection, which MongoDB creates on the first save. Rotating the tracker password invalidates existing sessions. Use a separate database name for any preview deployment where you want isolated progress.

## Deploy on Vercel

1. Import the GitHub repository into Vercel. Leave the root directory at the repository root. The checked-in `vercel.json` selects Vite, runs `npm ci` and `npm run build`, and publishes `dist`. The Express API runs at `/api/tracker` as a Node.js function. Select Node.js 24.x in project settings if prompted.
2. In **Settings → Environment Variables**, add `MONGODB_URI`, `MONGODB_DB`, and `STUDYOS_PASSWORD` for Production. These belong in the server environment. Keep their names as listed in `.env.example`.
3. Give the MongoDB database user read/write access to the selected database and configure your Atlas network access so the Vercel function can connect. URL-encode special characters in the database password when inserting it into the URI.
4. Deploy and sign in with `STUDYOS_PASSWORD`. Check that the sidebar reports a successful save. Reload the page to verify your progress is persisted.

See [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json) and [Vercel environment variables](https://vercel.com/docs/environment-variables).

## Bring over existing progress

From the old HTML tracker, choose **Save** to create a progress JSON file. In the new tracker, choose **Import progress JSON** and confirm the replacement. V4 broad modules remain in the archive with their associated sessions, and their detailed topics are restored from the V5 syllabus. Use **Download progress JSON** to back up the cloud plan or recover a draft after a failed save. Browsers with file picker support can also link a local JSON backup and save to it from the tracker.
