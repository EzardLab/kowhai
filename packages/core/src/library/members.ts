import { memberSchema } from "./schemas";
import { byTimeThenId, check, fail, insertEntry, ok, parsedList, readAll, readEntry, transact, type Library } from "./store";
import type { Member, Result } from "./types";

export interface NewMember {
  readonly name: string;
  readonly color: string;
}

export function addMember(library: Library, input: NewMember): Result<Member> {
  const checked = check(memberSchema, { id: library.newId(), name: input.name, color: input.color, addedAt: library.now() });
  if (!checked.ok) {
    return checked;
  }
  const member = checked.value;
  transact(library, () => {
    insertEntry(library, "members", member.id, member);
  });
  return ok(member);
}

export interface KnownMember extends NewMember {
  readonly id: string;
}

export function ensureMember(library: Library, input: KnownMember): Result<Member> {
  const existing = getMember(library, input.id);
  if (existing !== undefined) {
    return ok(existing);
  }
  const checked = check(memberSchema, { id: input.id, name: input.name, color: input.color, addedAt: library.now() });
  if (!checked.ok) {
    return checked;
  }
  const member = checked.value;
  transact(library, () => {
    insertEntry(library, "members", member.id, member);
  });
  return ok(member);
}

export function getMember(library: Library, id: string): Member | undefined {
  const parsed = memberSchema.safeParse(readEntry(library, "members", id));
  return parsed.success ? parsed.data : undefined;
}

export function listMembers(library: Library): Member[] {
  return parsedList(memberSchema, readAll(library, "members")).sort(byTimeThenId((member) => member.addedAt));
}

export function requireMember(library: Library, id: string): Result<Member> {
  const member = getMember(library, id);
  return member === undefined ? fail("member-not-found", `No member ${id}`) : ok(member);
}
