'use strict';

// ── Teachers ─────────────────────────────────────────────
const teachers = [
  { username: 'prof_sharma', password: 'teach123', name: 'Prof. R. Sharma', sic: 'FAC-001' },
  { username: 'prof_gupta',  password: 'teach123', name: 'Prof. S. Gupta',  sic: 'FAC-002' },
];

// ── Students ──────────────────────────────────────────────
// SIC format: SIC-YYYY-NNNN (year of joining + sequence)
const students = [
  { username: 'aarav',  password: 'student123', name: 'Aarav Shah',      roll: 3,  sic: 'SIC-2023-0003' },
  { username: 'priya',  password: 'student123', name: 'Priya Mehta',     roll: 6,  sic: 'SIC-2023-0006' },
  { username: 'rohit',  password: 'student123', name: 'Rohit Verma',     roll: 10, sic: 'SIC-2023-0010' },
  { username: 'sneha',  password: 'student123', name: 'Sneha Pillai',    roll: 15, sic: 'SIC-2023-0015' },
  { username: 'arjun',  password: 'student123', name: 'Arjun Nair',      roll: 21, sic: 'SIC-2023-0021' },
  { username: 'nisha',  password: 'student123', name: 'Nisha Reddy',     roll: 28, sic: 'SIC-2023-0028' },
  { username: 'dev',    password: 'student123', name: 'Dev Patel',       roll: 33, sic: 'SIC-2023-0033' },
  { username: 'kavya',  password: 'student123', name: 'Kavya Iyer',      roll: 36, sic: 'SIC-2023-0036' },
  { username: 'harsh',  password: 'student123', name: 'Harsh Joshi',     roll: 42, sic: 'SIC-2023-0042' },
  { username: 'meera',  password: 'student123', name: 'Meera Krishnan',  roll: 47, sic: 'SIC-2023-0047' },
  { username: 'kiran',  password: 'student123', name: 'Kiran Desai',     roll: 55, sic: 'SIC-2023-0055' },
  { username: 'tanvi',  password: 'student123', name: 'Tanvi Bose',      roll: 63, sic: 'SIC-2023-0063' },
];

// ── D-010: Faculty Advisor Assignments ────────────────────
// prof_sharma advises rolls 3–33 (first 7 students)
// prof_gupta  advises rolls 36–63 (last 5 students)
// academic_year: 2024 = AY 2024-25
const advisorAssignments = [
  {
    teacherUsername: 'prof_sharma',
    rolls: [3, 6, 10, 15, 21, 28, 33],
    year: 2024,
  },
  {
    teacherUsername: 'prof_gupta',
    rolls: [36, 42, 47, 55, 63],
    year: 2024,
  },
];

module.exports = { teachers, students, advisorAssignments };
