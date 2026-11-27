// passport.js holds the pure logic behind Proof of Skill.
// No DOM, no network. app.js uses it in the browser and the
// test suite uses it under test/. Keeping it separate from the
// fetching means the passport logic can be tested without GitHub.

export const GITHUB_API = "https://api.github.com";

// A GitHub username is 1 to 39 characters, letters, numbers and
// hyphens, and it cannot start or end with a hyphen.
export function isValidUsername(name) {
  if (!name || typeof name !== "string") return false;
  const clean = name.trim();
  if (clean.length < 1 || clean.length > 39) return false;
  return /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(clean);
}

// Words that show up in repo descriptions and names and tell us
// what the person actually does with the code. A repo that says
// "REST API with tests" is evidence of API work and testing, even
// if GitHub only reports its main language.
const DESCRIPTION_SKILLS = [
  ["react", "React"],
  ["next.js", "Next.js"],
  ["nextjs", "Next.js"],
  ["vue", "Vue"],
  ["angular", "Angular"],
  ["node", "Node.js"],
  ["express", "Express"],
  ["django", "Django"],
  ["flask", "Flask"],
  ["laravel", "Laravel"],
  ["docker", "Docker"],
  ["kubernetes", "Kubernetes"],
  ["terraform", "Terraform"],
  ["machine learning", "Machine Learning"],
  ["deep learning", "Machine Learning"],
  ["api", "API Design"],
  ["rest api", "API Design"],
  ["graphql", "GraphQL"],
  ["testing", "Testing"],
  ["tests", "Testing"],
  ["unit test", "Testing"],
  ["ci/cd", "CI/CD"],
  ["github actions", "CI/CD"],
  ["firebase", "Firebase"],
  ["postgres", "PostgreSQL"],
  ["mysql", "MySQL"],
  ["mongodb", "MongoDB"],
  ["redis", "Redis"],
  ["typescript", "TypeScript"],
  ["tailwind", "Tailwind CSS"],
  ["wordpress", "WordPress"],
  ["android", "Android"],
  ["ios", "iOS"],
  ["game", "Game Development"],
  ["cli", "CLI Tools"],
  ["chrome extension", "Browser Extensions"],
  ["data analysis", "Data Analysis"],
  ["visualization", "Data Visualisation"],
];

// Turn a raw skill name into something readable. Topics come back
// lowercase with hyphens, languages come back as GitHub spells them.
export function prettySkillName(name) {
  const clean = String(name || "").trim();
  if (!clean) return "";
  if (clean === "C++" || clean === "C#" || clean === "C") return clean;
  if (clean.toLowerCase() === "ios") return "iOS";
  if (clean.toLowerCase() === "macos") return "macOS";
  return clean
    .split(/[-_\s]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// Pull the skills out of one repo: its language, its topics, and
// the keywords in its name and description. Each skill remembers
// which repo it came from, so the passport can link the proof.
export function skillsFromRepo(repo) {
  const found = new Map();
  const add = (name) => {
    const clean = prettySkillName(name);
    if (clean) found.set(clean.toLowerCase(), clean);
  };

  if (repo.language) add(repo.language);
  const topics = Array.isArray(repo.topics) ? repo.topics : [];
  topics.forEach((topic) => add(topic));

  const text = `${repo.name || ""} ${repo.description || ""}`.toLowerCase();
  for (const [keyword, skill] of DESCRIPTION_SKILLS) {
    if (text.includes(keyword)) add(skill);
  }
  return [...found.values()];
}

function daysBetween(earlier, later) {
  return (later - earlier) / (1000 * 60 * 60 * 24);
}

// How strong is the evidence for one skill?
// Learning: one repo, little or no attention from others.
// Building: a couple of repos, or a few stars.
// Proven: three or more repos, at least ten stars between them,
// and something pushed in the last year. Recency matters because
// a skill you have not touched in years is not the same as one
// you use now.
export function levelForSkill({ repoCount, stars, lastPushAt, now }) {
  const current = now instanceof Date ? now : new Date(now || Date.now());
  const lastPush = lastPushAt ? new Date(lastPushAt) : null;
  const recent =
    lastPush && !Number.isNaN(lastPush.getTime())
      ? daysBetween(lastPush, current) <= 365
      : false;
  if (repoCount >= 3 && stars >= 10 && recent) return "Proven";
  if (repoCount >= 2 || stars >= 5) return "Building";
  return "Learning";
}

// Build a passport from a GitHub username and the repo list the
// public API returned for them. Forks are left out: a fork is
// someone else's work, and this passport is about what you built.
export function buildPassport(username, repos, now = new Date()) {
  const current = now instanceof Date ? now : new Date(now);
  const own = (Array.isArray(repos) ? repos : []).filter(
    (repo) => repo && !repo.fork
  );

  const bySkill = new Map();
  const addRepo = (repo) => {
    const entry = {
      name: repo.name || "",
      url: repo.html_url || "",
      description: repo.description || "",
      stars: repo.stargazers_count || 0,
      language: repo.language || null,
      pushedAt: repo.pushed_at || null,
      topics: Array.isArray(repo.topics) ? repo.topics : [],
    };
    for (const skill of skillsFromRepo(repo)) {
      const key = skill.toLowerCase();
      if (!bySkill.has(key)) {
        bySkill.set(key, { name: skill, repos: [] });
      }
      bySkill.get(key).repos.push(entry);
    }
  };
  own.forEach(addRepo);

  const skills = [...bySkill.values()]
    .map((skill) => {
      const stars = skill.repos.reduce((n, r) => n + r.stars, 0);
      const lastPush = skill.repos
        .map((r) => r.pushedAt)
        .filter(Boolean)
        .sort()
        .pop();
      return {
        name: skill.name,
        level: levelForSkill({
          repoCount: skill.repos.length,
          stars,
          lastPushAt: lastPush || null,
          now: current,
        }),
        repoCount: skill.repos.length,
        stars,
        lastActive: lastPush || null,
        repos: skill.repos
          .slice()
          .sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name)),
      };
    })
    .sort(
      (a, b) =>
        b.repoCount - a.repoCount || b.stars - a.stars || a.name.localeCompare(b.name)
    );

  return {
    username,
    generatedAt: current.toISOString(),
    totalRepos: own.length,
    totalStars: own.reduce((n, r) => n + (r.stargazers_count || 0), 0),
    skills,
  };
}

// Compare a fresh passport against the one it was built from.
// Returns what is new, what changed, and what went away, so the
// page can show whether the passport is still true.
export function diffPassports(oldPassport, newPassport) {
  const oldRepos = new Map();
  const newRepos = new Map();
  const collect = (passport, map) => {
    for (const skill of passport.skills || []) {
      for (const repo of skill.repos || []) {
        if (!map.has(repo.name)) map.set(repo.name, repo);
      }
    }
  };
  collect(oldPassport || {}, oldRepos);
  collect(newPassport || {}, newRepos);

  const addedRepos = [];
  const removedRepos = [];
  const starChanges = [];
  for (const [name, repo] of newRepos) {
    if (!oldRepos.has(name)) {
      addedRepos.push(repo);
    } else if (repo.stars !== oldRepos.get(name).stars) {
      starChanges.push({
        name,
        url: repo.url,
        oldStars: oldRepos.get(name).stars,
        newStars: repo.stars,
      });
    }
  }
  for (const [name, repo] of oldRepos) {
    if (!newRepos.has(name)) removedRepos.push(repo);
  }

  const oldSkills = new Map(
    (oldPassport.skills || []).map((s) => [s.name.toLowerCase(), s])
  );
  const newSkills = new Map(
    (newPassport.skills || []).map((s) => [s.name.toLowerCase(), s])
  );
  const addedSkills = [];
  const levelChanges = [];
  for (const [key, skill] of newSkills) {
    if (!oldSkills.has(key)) {
      addedSkills.push(skill);
    } else if (oldSkills.get(key).level !== skill.level) {
      levelChanges.push({
        name: skill.name,
        oldLevel: oldSkills.get(key).level,
        newLevel: skill.level,
      });
    }
  }

  return { addedRepos, removedRepos, starChanges, addedSkills, levelChanges };
}

// A short line saying, in plain words, what the verify step found.
// "Nothing changed" is a good result, and it says so.
export function summarizeDiff(diff) {
  const parts = [];
  if (diff.addedRepos.length > 0) {
    parts.push(
      `${diff.addedRepos.length} new repo${diff.addedRepos.length === 1 ? "" : "s"}`
    );
  }
  if (diff.starChanges.length > 0) {
    parts.push(
      `${diff.starChanges.length} repo${diff.starChanges.length === 1 ? "" : "s"} gained or lost stars`
    );
  }
  if (diff.addedSkills.length > 0) {
    parts.push(
      `${diff.addedSkills.length} new skill${diff.addedSkills.length === 1 ? "" : "s"}`
    );
  }
  if (diff.levelChanges.length > 0) {
    parts.push(`${diff.levelChanges.length} skill level${diff.levelChanges.length === 1 ? "" : "s"} changed`);
  }
  if (diff.removedRepos.length > 0) {
    parts.push(`${diff.removedRepos.length} repo${diff.removedRepos.length === 1 ? "" : "s"} no longer listed`);
  }
  if (parts.length === 0) {
    return "Nothing changed. The passport still matches the live GitHub data.";
  }
  return `Since this passport was made: ${parts.join(", ")}.`;
}

// Endorsements are peer claims, not proof. They live in the
// browser only, and the page labels them as unverified.
export const ENDORSEMENT_KEY = "proof-of-skill-endorsements";
export const MAX_ENDORSEMENTS = 50;

export function addEndorsement(list, endorsement) {
  const name = (endorsement.name || "").trim();
  const skill = (endorsement.skill || "").trim();
  const note = (endorsement.note || "").trim();
  if (!name || !skill || !note) return [...(list || [])];
  const entry = {
    name: name.slice(0, 60),
    skill: skill.slice(0, 60),
    note: note.slice(0, 280),
    date: endorsement.date || new Date().toISOString().slice(0, 10),
  };
  return [entry, ...(list || [])].slice(0, MAX_ENDORSEMENTS);
}

export function loadEndorsements(storage) {
  try {
    const raw = storage.getItem(ENDORSEMENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item && typeof item.name === "string" && typeof item.skill === "string"
    );
  } catch {
    return [];
  }
}

export function saveEndorsements(storage, list) {
  try {
    storage.setItem(ENDORSEMENT_KEY, JSON.stringify(list || []));
  } catch {
    // storage unavailable, the page still works without endorsements
  }
}

// Shareable links: a passport lives in the URL hash as
// #user=<name>, so the link can be copied and sent to someone.
// Anyone opening it gets the same passport built from live data.
export const HASH_USER_PARAM = "user";

export function encodeUserInHash(username) {
  const clean = (username || "").trim();
  if (!clean) return "";
  return `#${HASH_USER_PARAM}=${encodeURIComponent(clean)}`;
}

export function decodeUserFromHash(hash) {
  if (!hash || typeof hash !== "string") return "";
  try {
    const raw = hash.startsWith("#") ? hash.slice(1) : hash;
    const value = new URLSearchParams(raw).get(HASH_USER_PARAM);
    if (!value) return "";
    return value.trim();
  } catch {
    return "";
  }
}

// The demo passport: a small made-up user, clearly labelled as a
// demo, so anyone can see how a passport looks without typing a
// name. It is built from the same code as a real passport, just
// from sample repos instead of live GitHub data.
export const DEMO_REPOS = [
  {
    name: "market-stall",
    html_url: "https://github.com/demo-dev/market-stall",
    description: "A simple shopfront with a cart, built with React and a Node API",
    stargazers_count: 14,
    language: "JavaScript",
    pushed_at: "2026-11-20T10:00:00Z",
    topics: ["react", "ecommerce"],
    fork: false,
  },
  {
    name: "market-stall-api",
    html_url: "https://github.com/demo-dev/market-stall-api",
    description: "REST API for the shopfront, with tests and GitHub Actions",
    stargazers_count: 9,
    language: "JavaScript",
    pushed_at: "2026-11-18T10:00:00Z",
    topics: ["api", "testing"],
    fork: false,
  },
  {
    name: "word-game",
    html_url: "https://github.com/demo-dev/word-game",
    description: "A word guessing game in Python, my first side project",
    stargazers_count: 2,
    language: "Python",
    pushed_at: "2026-09-02T10:00:00Z",
    topics: [],
    fork: false,
  },
];

export function buildDemoPassport(now = new Date()) {
  const passport = buildPassport("demo-dev", DEMO_REPOS, now);
  passport.isDemo = true;
  return passport;
}
