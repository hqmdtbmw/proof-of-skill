// app.js wires the page up to GitHub. It fetches a user's public
// repos, builds the passport with passport.js and renders it.
// The real logic is in passport.js, this file just talks to the
// network and the page.

import {
  addEndorsement,
  buildDemoPassport,
  buildPassport,
  decodeUserFromHash,
  diffPassports,
  encodeUserInHash,
  isValidUsername,
  loadEndorsements,
  saveEndorsements,
  summarizeDiff,
} from "./passport.js";

const form = document.getElementById("user-form");
const input = document.getElementById("username-input");
const submitButton = document.getElementById("build-button");
const demoButton = document.getElementById("demo-button");
const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");
const endorseForm = document.getElementById("endorse-form");
const endorseName = document.getElementById("endorse-name");
const endorseSkill = document.getElementById("endorse-skill");
const endorseNote = document.getElementById("endorse-note");
const endorseList = document.getElementById("endorse-list");
const endorseSection = document.getElementById("endorsements");
const endorseStatus = document.getElementById("endorse-status");

let currentPassport = null;

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
  statusEl.hidden = !message;
}

function setLoading(loading) {
  submitButton.disabled = loading;
  submitButton.textContent = loading ? "Building…" : "Build the passport";
}

// Fetch a user's public repos from GitHub. No token needed, this
// is the public API. Throws a named error the caller can explain.
async function fetchRepos(username) {
  const url = `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`;
  const response = await fetch(url, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (response.status === 404) {
    const error = new Error("user not found");
    error.code = "not-found";
    throw error;
  }
  if (response.status === 403) {
    const error = new Error("rate limited");
    error.code = "rate-limited";
    throw error;
  }
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status}`);
  }
  return response.json();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = input.value.trim();
  if (!isValidUsername(username)) {
    setStatus("That does not look like a GitHub username. Letters, numbers and hyphens, up to 39 characters.", true);
    input.focus();
    return;
  }
  await loadPassport(username);
});

demoButton.addEventListener("click", () => {
  currentPassport = buildDemoPassport();
  history.replaceState(null, "", window.location.pathname);
  setStatus("");
  renderPassport(currentPassport);
});

async function loadPassport(username) {
  setLoading(true);
  resultsEl.innerHTML = "";
  setStatus(`Fetching ${username}'s public repos from GitHub…`);
  history.replaceState(null, "", encodeUserInHash(username));
  try {
    const repos = await fetchRepos(username);
    currentPassport = buildPassport(username, repos);
    setStatus("");
    renderPassport(currentPassport);
  } catch (error) {
    console.error(error);
    if (error.code === "not-found") {
      setStatus(`No GitHub user called "${username}". Check the spelling and try again.`, true);
    } else if (error.code === "rate-limited") {
      setStatus("GitHub is rate limiting right now. Wait a few minutes and try again.", true);
    } else {
      setStatus("Could not reach GitHub right now. Check your connection and try again.", true);
    }
  } finally {
    setLoading(false);
  }
}

// Rebuild the passport from live data and show what changed.
// This is the whole point: anyone can check the passport is
// still true, without trusting us.
async function verifyPassport() {
  if (!currentPassport || currentPassport.isDemo) return;
  const button = document.getElementById("verify-button");
  const verifyEl = document.getElementById("verify-result");
  button.disabled = true;
  button.textContent = "Checking…";
  try {
    const repos = await fetchRepos(currentPassport.username);
    const fresh = buildPassport(currentPassport.username, repos);
    const diff = diffPassports(currentPassport, fresh);
    verifyEl.hidden = false;
    verifyEl.innerHTML = `
      <p><strong>${escapeHtml(summarizeDiff(diff))}</strong></p>
      ${diffList(diff)}
      <p class="muted">Checked just now against the live GitHub API.</p>`;
    currentPassport = fresh;
  } catch (error) {
    console.error(error);
    verifyEl.hidden = false;
    verifyEl.innerHTML = `<p class="error">Could not reach GitHub to verify right now. Try again in a bit.</p>`;
  } finally {
    button.disabled = false;
    button.textContent = "Verify against live GitHub data";
  }
}

function diffList(diff) {
  const lines = [];
  for (const repo of diff.addedRepos) {
    lines.push(`<li>New repo: <a href="${repo.url}" target="_blank" rel="noopener">${escapeHtml(repo.name)}</a></li>`);
  }
  for (const change of diff.starChanges) {
    lines.push(`<li>${escapeHtml(change.name)}: ${change.oldStars} stars to ${change.newStars} stars</li>`);
  }
  for (const skill of diff.addedSkills) {
    lines.push(`<li>New skill: ${escapeHtml(skill.name)}</li>`);
  }
  for (const change of diff.levelChanges) {
    lines.push(`<li>${escapeHtml(change.name)} moved from ${change.oldLevel} to ${change.newLevel}</li>`);
  }
  for (const repo of diff.removedRepos) {
    lines.push(`<li>Repo no longer listed: ${escapeHtml(repo.name)}</li>`);
  }
  if (lines.length === 0) return "";
  return `<ul>${lines.join("")}</ul>`;
}

function downloadJson() {
  if (!currentPassport) return;
  const data = JSON.stringify(currentPassport, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${currentPassport.username}-passport.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function copyShareLink() {
  const button = document.getElementById("copy-link");
  const url = `${window.location.origin}${window.location.pathname}${encodeUserInHash(currentPassport.username)}`;
  navigator.clipboard
    .writeText(url)
    .then(() => {
      button.textContent = "Copied";
      setTimeout(() => {
        button.textContent = "Copy share link";
      }, 2000);
    })
    .catch(() => {
      button.textContent = "Copy did not work, copy the address bar instead";
    });
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const LEVEL_LABEL = {
  Learning: "Learning",
  Building: "Building",
  Proven: "Proven",
};

function skillCard(skill) {
  const repos = skill.repos
    .map(
      (repo) => `<li>
        <a href="${repo.url}" target="_blank" rel="noopener">${escapeHtml(repo.name)}</a>
        <span class="muted">${repo.stars} star${repo.stars === 1 ? "" : "s"}${repo.description ? ` · ${escapeHtml(repo.description)}` : ""}</span>
      </li>`
    )
    .join("");
  const lastActive = skill.lastActive
    ? ` · last active ${new Date(skill.lastActive).toLocaleDateString()}`
    : "";
  return `
    <article class="skill">
      <header>
        <h3>${escapeHtml(skill.name)}</h3>
        <span class="level level-${skill.level.toLowerCase()}">${LEVEL_LABEL[skill.level]}</span>
      </header>
      <p class="muted">${skill.repoCount} repo${skill.repoCount === 1 ? "" : "s"} · ${skill.stars} star${skill.stars === 1 ? "" : "s"}${lastActive}</p>
      <p class="proof-label">Proved by:</p>
      <ul class="proof">${repos}</ul>
    </article>`;
}

function renderPassport(passport) {
  const date = new Date(passport.generatedAt).toLocaleString();
  const demoNote = passport.isDemo
    ? `<p class="demo-note"><strong>Demo passport.</strong> This is made-up sample data so you can see how a passport looks. Type a real GitHub username above to build a real one.</p>`
    : "";
  const emptyNote =
    passport.skills.length === 0
      ? `<p><strong>${escapeHtml(passport.username)} has no public repos</strong>, so there is nothing to build a passport from yet. Public repos are the evidence. Once they push some code, come back and build it again.</p>`
      : "";

  resultsEl.innerHTML = `
    <section class="passport" aria-live="polite">
      <p class="passport-user">${escapeHtml(passport.username)}</p>
      <h2>Skill passport</h2>
      ${demoNote}
      ${emptyNote}
      <p class="counts">${passport.totalRepos} public repos · ${passport.totalStars} stars in total · built ${escapeHtml(date)}</p>
      ${passport.skills.map(skillCard).join("")}
      <div class="actions">
        ${passport.isDemo ? "" : `<button type="button" id="verify-button">Verify against live GitHub data</button>`}
        <button type="button" id="export-button">Download passport as JSON</button>
        ${passport.isDemo ? "" : `<button type="button" id="copy-link">Copy share link</button>`}
      </div>
      <p id="verify-result" class="verify" hidden></p>
      <p class="note">Skills come from public repos only: languages, topics and descriptions, plus stars and how recently the code was pushed. Private work does not show up here, so this passport shows part of a person, not the whole of them.</p>
    </section>`;

  document.getElementById("export-button").addEventListener("click", downloadJson);
  const verifyButton = document.getElementById("verify-button");
  if (verifyButton) verifyButton.addEventListener("click", verifyPassport);
  const copyButton = document.getElementById("copy-link");
  if (copyButton) copyButton.addEventListener("click", copyShareLink);

  renderEndorsements();
}

function renderEndorsements() {
  const list = loadEndorsements(window.localStorage);
  if (!currentPassport) return;
  endorseSection.hidden = false;
  if (list.length === 0) {
    endorseList.innerHTML = `<li class="muted">No endorsements yet. If you have worked with ${escapeHtml(currentPassport.username)}, add one below.</li>`;
    return;
  }
  endorseList.innerHTML = list
    .map(
      (item) => `<li>
        <strong>${escapeHtml(item.name)}</strong> endorses <strong>${escapeHtml(item.skill)}</strong>
        <span class="muted"> · ${escapeHtml(item.date)}</span>
        <p>${escapeHtml(item.note)}</p>
      </li>`
    )
    .join("");
}

endorseForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = endorseName.value.trim();
  const skill = endorseSkill.value.trim();
  const note = endorseNote.value.trim();
  if (!name || !skill || !note) {
    endorseStatus.textContent = "Fill in all three: your name, the skill, and a short note.";
    endorseStatus.hidden = false;
    return;
  }
  const list = addEndorsement(loadEndorsements(window.localStorage), {
    name,
    skill,
    note,
  });
  saveEndorsements(window.localStorage, list);
  endorseForm.reset();
  endorseStatus.textContent = "Thanks, your endorsement is saved in this browser.";
  endorseStatus.hidden = false;
  renderEndorsements();
});

renderEndorsements();

// If the link carried a username, it wins. Build that passport
// straight away.
const sharedUser = decodeUserFromHash(window.location.hash);
if (sharedUser && isValidUsername(sharedUser)) {
  input.value = sharedUser;
  loadPassport(sharedUser);
}
