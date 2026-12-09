// Run: node artifacts/bot/test/auth.test.ts — passwords and permissions for the Hovina admin.
declare const process: { exit(code: number): never };
import { can, checkPassword, hashPassword, passwordProblem, permsOf, type AdminUser } from '../src/auth.ts';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) { fails++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); } else console.log(`ok   ${name}`);
};

const h = await hashPassword('Hovina2026x');
eq('hash is pbkdf2 with a salt', h.startsWith('pbkdf2$100000$'), true);
eq('two hashes of the same password differ (salted)', h === (await hashPassword('Hovina2026x')), false);
eq('right password matches', await checkPassword('Hovina2026x', h), true);
eq('wrong password does not', await checkPassword('Hovina2026y', h), false);
eq('no password set never matches', await checkPassword('anything', null), false);
eq('short password refused', !!passwordProblem('abc123'), true);
eq('letters only refused', !!passwordProblem('abcdefghijkl'), true);
eq('good password accepted', passwordProblem('Hovina2026x'), null);

const u = (over: Partial<AdminUser>): AdminUser => ({ id: 1, name: 'T', email: 't@x.co', phone: null, password_hash: h, role: 'member', perms: '["inbox"]', is_active: 1, invite_token: null, invite_expires: 0, created_by: null, created_at: 0, last_login_at: 0, ...over });
eq('member with inbox can use the inbox', can(u({}), 'inbox'), true);
eq('…but not the team page', can(u({}), 'team'), false);
eq('owner can do everything', can(u({ role: 'owner', perms: '[]' }), 'team'), true);
eq('switched-off member can do nothing', can(u({ is_active: 0 }), 'inbox'), false);
eq('unknown permission keys are ignored', permsOf(u({ perms: '["inbox","hack"]' })), ['inbox']);
eq('broken permission list means none', permsOf(u({ perms: 'nope' })), []);

if (fails) { console.log(`\n${fails} failed`); process.exit(1); } else console.log('\nall passed');
