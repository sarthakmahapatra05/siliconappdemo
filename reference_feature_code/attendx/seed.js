'use strict';
require('dotenv').config();
const bcrypt   = require('bcryptjs');
const dbModule = require('./db');
const { teachers, students, advisorAssignments } = require('./demo-data');

const HASH_ROUNDS = 10;

async function seed() {
  await dbModule.initDb();
  dbModule.createSchema();
  const stmts = dbModule.stmts;

  console.log('\n  AttendX — Demo Seeder\n');
  let seeded = 0;

  for (const t of teachers) {
    const hash = await bcrypt.hash(t.password, HASH_ROUNDS);
    dbModule.db.run(
      'INSERT OR REPLACE INTO users (username,password_hash,role,roll,name,sic_number) VALUES (?,?,?,?,?,?)',
      [t.username, hash, 'teacher', null, t.name, t.sic || null]
    );
    console.log(`  ✔ Teacher  ${t.username.padEnd(16)} ${t.name}  (SIC: ${t.sic || '—'})`);
    seeded++;
  }

  for (const s of students) {
    const hash = await bcrypt.hash(s.password, HASH_ROUNDS);
    dbModule.db.run(
      'INSERT OR REPLACE INTO users (username,password_hash,role,roll,name,sic_number) VALUES (?,?,?,?,?,?)',
      [s.username, hash, 'student', s.roll, s.name, s.sic || null]
    );
    console.log(`  ✔ Student  ${s.username.padEnd(16)} Roll #${String(s.roll).padEnd(4)} ${s.name}  (SIC: ${s.sic})`);
    seeded++;
  }

  // D-010: Seed faculty advisor assignments
  console.log('\n  Faculty Advisor Assignments (AY 2024-25):\n');
  for (const assignment of advisorAssignments) {
    const teacher = stmts.getUserByUsername.get(assignment.teacherUsername);
    if (!teacher) { console.warn(`  ⚠ Teacher not found: ${assignment.teacherUsername}`); continue; }

    for (const roll of assignment.rolls) {
      stmts.assignAdvisor.run(teacher.id, roll, assignment.year);
    }
    console.log(`  ✔ ${teacher.name} → advises rolls [${assignment.rolls.join(', ')}]`);
  }

  // Write to disk immediately
  const data = require('./db').db;
  const fs   = require('fs');
  const path = require('path');
  try {
    const buf = require('sql.js');
    // Force immediate flush via the exported flushDb
  } catch {}
  // Use the module's own scheduleSave path
  process.emit('SIGTERM'); // triggers flushDb → writeFileSync

  console.log(`\n  ${seeded} users seeded.\n`);
  console.log('  Login credentials:');
  console.log('    Teachers  → password: teach123');
  console.log('    Students  → password: student123\n');
}

seed().catch(e => { console.error(e); process.exit(1); });
