import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addEndorsement,
  buildDemoPassport,
  buildPassport,
  decodeUserFromHash,
  diffPassports,
  encodeUserInHash,
  isValidUsername,
  levelForSkill,
  loadEndorsements,
  saveEndorsements,
  skillsFromRepo,
  summarizeDiff,
} from "../passport.js";

const NOW = new Date("2026-11-27T12:00:00Z");

function repo(overrides = {}) {
  return {
    name: "sample",
    html_url: "https://github.com/someone/sample",
    description: "",
    stargazers_count: 0,
    language: "JavaScript",
    pushed_at: "2026-11-20T10:00:00Z",
    topics: [],
    fork: false,
    ...overrides,
  };
}

test("username rules accept a normal name and reject bad ones", () => {
  assert.equal(isValidUsername("hqmdtbmw"), true);
  assert.equal(isValidUsername("a"), true);
  assert.equal(isValidUsername("user-name-1"), true);
  assert.equal(isValidUsername(""), false);
  assert.equal(isValidUsername("-name"), false);
  assert.equal(isValidUsername("name-"), false);
  assert.equal(isValidUsername("has space"), false);
  assert.equal(isValidUsername("x".repeat(40)), false);
});

test("skill names keep their proper casing", () => {
  const skills = skillsFromRepo(
    repo({ language: "C++", topics: [], description: "An iOS app" })
  );
  assert.ok(skills.includes("iOS"));
  assert.ok(skills.includes("C++"));
});

test("skills come from language, topics and description words", () => {
  const skills = skillsFromRepo(
    repo({
      name: "shop-api",
      description: "REST API with tests, Docker included",
      language: "TypeScript",
      topics: ["react"],
    })
  );
  assert.ok(skills.includes("TypeScript"));
  assert.ok(skills.includes("React"));
  assert.ok(skills.includes("API Design"));
  assert.ok(skills.includes("Testing"));
  assert.ok(skills.includes("Docker"));
});

test("the same skill is listed once per repo", () => {
  const skills = skillsFromRepo(
    repo({ description: "React app built with React", topics: ["react"] })
  );
  assert.equal(skills.filter((s) => s === "React").length, 1);
});

test("a repo with no language still gives skills from its topics", () => {
  const skills = skillsFromRepo(
    repo({ language: null, topics: ["machine-learning"] })
  );
  assert.deepEqual(skills, ["Machine Learning"]);
});

test("levels follow repos, stars and recency", () => {
  assert.equal(
    levelForSkill({ repoCount: 1, stars: 0, lastPushAt: "2026-11-20T00:00:00Z", now: NOW }),
    "Learning"
  );
  assert.equal(
    levelForSkill({ repoCount: 2, stars: 1, lastPushAt: "2026-11-20T00:00:00Z", now: NOW }),
    "Building"
  );
  assert.equal(
    levelForSkill({ repoCount: 3, stars: 12, lastPushAt: "2026-11-20T00:00:00Z", now: NOW }),
    "Proven"
  );
  assert.equal(
    levelForSkill({ repoCount: 4, stars: 40, lastPushAt: "2024-01-01T00:00:00Z", now: NOW }),
    "Building"
  );
});

test("a passport counts repos and stars and links every skill to its repos", () => {
  const passport = buildPassport(
    "someone",
    [
      repo({ name: "a", stargazers_count: 5 }),
      repo({ name: "b", stargazers_count: 3, language: "Python" }),
      repo({ name: "c", stargazers_count: 0, language: "Python", fork: true }),
    ],
    NOW
  );
  assert.equal(passport.username, "someone");
  assert.equal(passport.totalRepos, 2);
  assert.equal(passport.totalStars, 8);
  const python = passport.skills.find((s) => s.name === "Python");
  assert.equal(python.repoCount, 1);
  assert.equal(python.repos[0].name, "b");
  assert.equal(python.repos[0].url, "https://github.com/someone/sample");
});

test("forks are left out of the passport", () => {
  const passport = buildPassport("someone", [repo({ fork: true })], NOW);
  assert.equal(passport.totalRepos, 0);
  assert.deepEqual(passport.skills, []);
});

test("a user with no public repos gets an empty passport, not an error", () => {
  const passport = buildPassport("someone", [], NOW);
  assert.equal(passport.totalRepos, 0);
  assert.equal(passport.totalStars, 0);
  assert.deepEqual(passport.skills, []);
});

test("verify finds a new repo, a star change and a new skill", () => {
  const oldPassport = buildPassport("someone", [repo({ name: "a" })], NOW);
  const newPassport = buildPassport(
    "someone",
    [
      repo({ name: "a", stargazers_count: 4 }),
      repo({ name: "b", language: "Go", stargazers_count: 1 }),
    ],
    NOW
  );
  const diff = diffPassports(oldPassport, newPassport);
  assert.equal(diff.addedRepos.length, 1);
  assert.equal(diff.addedRepos[0].name, "b");
  assert.equal(diff.starChanges.length, 1);
  assert.equal(diff.starChanges[0].oldStars, 0);
  assert.equal(diff.starChanges[0].newStars, 4);
  assert.ok(diff.addedSkills.some((s) => s.name === "Go"));
});

test("verify says nothing changed when the data is the same", () => {
  const first = buildPassport("someone", [repo()], NOW);
  const second = buildPassport("someone", [repo()], NOW);
  const diff = diffPassports(first, second);
  assert.deepEqual(diff.addedRepos, []);
  assert.deepEqual(diff.starChanges, []);
  assert.equal(
    summarizeDiff(diff),
    "Nothing changed. The passport still matches the live GitHub data."
  );
});

test("verify notices a repo that disappeared", () => {
  const oldPassport = buildPassport("someone", [repo({ name: "a" }), repo({ name: "b" })], NOW);
  const newPassport = buildPassport("someone", [repo({ name: "a" })], NOW);
  const diff = diffPassports(oldPassport, newPassport);
  assert.equal(diff.removedRepos.length, 1);
  assert.equal(diff.removedRepos[0].name, "b");
});

test("the share link round-trips a username", () => {
  assert.equal(encodeUserInHash("hqmdtbmw"), "#user=hqmdtbmw");
  assert.equal(decodeUserFromHash("#user=hqmdtbmw"), "hqmdtbmw");
  assert.equal(decodeUserFromHash(""), "");
  assert.equal(decodeUserFromHash("#user="), "");
  assert.equal(encodeUserInHash("  "), "");
});

test("endorsements need a name, a skill and a note", () => {
  const list = addEndorsement([], {
    name: "Ada",
    skill: "React",
    note: "Built our shopfront with me, solid work.",
    date: "2026-11-27",
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].name, "Ada");
  assert.equal(list[0].date, "2026-11-27");
  const rejected = addEndorsement(list, { name: "Ada", skill: "", note: "nice" });
  assert.equal(rejected.length, 1);
});

test("endorsements survive a save and load round trip", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };
  const list = addEndorsement([], {
    name: "Ada",
    skill: "React",
    note: "Good to work with.",
    date: "2026-11-27",
  });
  saveEndorsements(storage, list);
  assert.deepEqual(loadEndorsements(storage), list);
  assert.deepEqual(loadEndorsements({ getItem: () => "not json" }), []);
});

test("the demo passport is labelled a demo and has real skills", () => {
  const demo = buildDemoPassport(NOW);
  assert.equal(demo.isDemo, true);
  assert.equal(demo.username, "demo-dev");
  assert.ok(demo.skills.length >= 3);
  const react = demo.skills.find((s) => s.name === "React");
  assert.ok(react);
  assert.equal(react.level, "Building");
  assert.equal(react.repos.length, 1);
});
