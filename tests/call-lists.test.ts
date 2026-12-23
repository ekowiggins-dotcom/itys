import { beforeAll, describe, expect, it } from "vitest";
import { callsForMember } from "@/server/call-views";
import { postCallList, startWithCallList } from "@/server/call-lists";
import { createCall, pick } from "@/server/calls";
import type { Db } from "@/server/db/types";
import { groupForMember, invitePreview, joinGroup, myGroups } from "@/server/groups";
import { inbox } from "@/server/notifications";
import { signUp, testDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await testDb();
});

const T0 = new Date("2026-12-23T12:00:00Z");
const at = (iso: string) => new Date(iso).toISOString();
const item = (text: string, lockAt: string, eventAt: string) => ({ text, kind: "member" as const, lockAt: at(lockAt), eventAt: at(eventAt) });
const LIST = [
  item("Who’ll get the first text after midnight?", "2026-12-31T18:00:00Z", "2027-01-01T09:00:00Z"),
  item("Who’ll last longest in Dry January?", "2027-01-06T18:00:00Z", "2027-02-01T09:00:00Z"),
  item("Who’ll get married first?", "2027-01-06T18:00:00Z", "2027-12-31T09:00:00Z"),
];
let ip = 0;
const nextIp = () => `10.1.0.${++ip}`;

describe("a list of calls", () => {
  it("starts a group alone: every question is posted, with only you to pick so far", async () => {
    const { user: ada } = await signUp(db, "Ada");
    const { groupId, callIds } = await startWithCallList(db, ada, { groupName: "Uni crew", timeZone: "Europe/Istanbul", items: LIST, list: "2027" }, T0);
    expect(callIds).toHaveLength(3);
    const views = await callsForMember(db, ada, groupId, T0);
    expect(views.map((c) => c.list)).toEqual(["2027", "2027", "2027"]);
    expect(views.map((c) => c.text).sort()).toEqual(LIST.map((i) => i.text).sort());
    for (const c of views) expect(c.options.map((o) => o.label)).toEqual(["Ada"]);
  });

  it("adds friends as answers when they join, until picks close", async () => {
    const { user: ada } = await signUp(db, "Ada");
    const { user: bo } = await signUp(db, "Bo");
    const { user: cem } = await signUp(db, "Cem");
    const { groupId, callIds } = await startWithCallList(db, ada, { groupName: "Flat", timeZone: "UTC", items: LIST }, T0);
    const token = (await groupForMember(db, ada, groupId)).inviteToken!;
    await joinGroup(db, bo, token, "Bo", nextIp(), new Date("2026-12-24T12:00:00Z"));
    let views = await callsForMember(db, bo, groupId, new Date("2026-12-24T12:00:00Z"));
    for (const c of views) expect(c.options.map((o) => o.label)).toEqual(["Ada", "Bo"]);
    // Bo can pick themself or Ada straight away.
    await pick(db, bo, callIds[0], bo.id, new Date("2026-12-24T12:01:00Z"));

    // Cem joins on 2 January: the night question is closed and stays as it was; the others take him in.
    const late = new Date("2027-01-02T12:00:00Z");
    await joinGroup(db, cem, token, "Cem", nextIp(), late);
    views = await callsForMember(db, cem, groupId, late);
    const names = (text: string) => views.find((c) => c.text === text)!.options.map((o) => o.label);
    expect(names(LIST[0].text)).toEqual(["Ada", "Bo"]);
    expect(names(LIST[1].text)).toEqual(["Ada", "Bo", "Cem"]);
    expect(names(LIST[2].text)).toEqual(["Ada", "Bo", "Cem"]);
  });

  it("joining twice, or joining a call about you, doesn't add you as an answer", async () => {
    const { user: ada } = await signUp(db, "Ada");
    const { user: bo } = await signUp(db, "Bo");
    const { user: cem } = await signUp(db, "Cem");
    const { groupId } = await startWithCallList(db, ada, { groupName: "Flat", timeZone: "UTC", items: LIST }, T0);
    const token = (await groupForMember(db, ada, groupId)).inviteToken!;
    await joinGroup(db, bo, token, "Bo", nextIp(), T0);
    await joinGroup(db, cem, token, "Cem", nextIp(), T0);
    await joinGroup(db, cem, token, "Cem", nextIp(), T0);
    // An ordinary "who" call about Cem, made while he is in; he never becomes an answer to it.
    const about = await createCall(db, ada, groupId, { text: "Who’ll carry Cem home?", kind: "member", subjectId: cem.id, lockAt: at("2026-12-31T18:00:00Z"), eventAt: at("2027-01-01T09:00:00Z") }, T0);
    const views = await callsForMember(db, ada, groupId, T0);
    expect(views.find((c) => c.id === about)!.options.map((o) => o.label)).toEqual(["Ada", "Bo"]);
    expect(views.find((c) => c.text === LIST[1].text)!.options.map((o) => o.label)).toEqual(["Ada", "Bo", "Cem"]);
  });

  it("in an existing group, everyone is an answer and the group is told once", async () => {
    const { user: ada } = await signUp(db, "Ada");
    const { user: bo } = await signUp(db, "Bo");
    const { groupId } = await startWithCallList(db, ada, { groupName: "Flat", timeZone: "UTC", items: LIST.slice(0, 2) }, T0);
    await joinGroup(db, bo, (await groupForMember(db, ada, groupId)).inviteToken!, "Bo", nextIp(), T0);
    const more = [item("Who’ll move out first?", "2027-01-06T18:00:00Z", "2027-12-31T09:00:00Z"), item("Who’ll get a pet first?", "2027-01-06T18:00:00Z", "2027-12-31T09:00:00Z")];
    await postCallList(db, bo, groupId, more, T0);
    const created = (await inbox(db, ada)).filter((n) => n.type === "call_created");
    expect(created).toHaveLength(1);
    const views = await callsForMember(db, ada, groupId, T0);
    expect(views.find((c) => c.text === "Who’ll get a pet first?")!.options.map((o) => o.label)).toEqual(["Ada", "Bo"]);
  });

  it("the invite link shows who started the list and its open questions, and nothing once they're closed", async () => {
    const { user: ada } = await signUp(db, "Ada");
    const { groupId } = await startWithCallList(db, ada, { groupName: "Uni crew", timeZone: "Europe/Istanbul", items: LIST, list: "2027" }, T0);
    const token = (await groupForMember(db, ada, groupId)).inviteToken!;
    const before = await invitePreview(db, token, nextIp(), null, T0);
    expect(before!.list).toMatchObject({ name: "2027", by: "Ada", timeZone: "Europe/Istanbul" });
    expect(before!.list!.questions.map((q) => q.text)).toEqual(LIST.map((i) => i.text));
    // After New Year's Eve the night question is gone from the invite; after 6 January there's no list to show.
    expect((await invitePreview(db, token, nextIp(), null, new Date("2027-01-02T12:00:00Z")))!.list!.questions).toHaveLength(2);
    expect((await invitePreview(db, token, nextIp(), null, new Date("2027-01-07T12:00:00Z")))!.list).toBeNull();
    // An ordinary call doesn't show on the invite.
    const { user: bo } = await signUp(db, "Bo");
    const { groupId: plain } = await startWithCallList(db, bo, { groupName: "Flat", timeZone: "UTC", items: LIST }, T0);
    await createCall(db, bo, plain, { text: "Will it snow?", kind: "yes_no", lockAt: at("2026-12-31T18:00:00Z"), eventAt: at("2027-01-01T09:00:00Z") }, T0);
    expect((await invitePreview(db, (await groupForMember(db, bo, plain)).inviteToken!, nextIp(), null, T0))!.list!.questions).toHaveLength(3);
  });

  it("is all or nothing, and checked before the group is made", async () => {
    const { user } = await signUp(db, "Dee");
    const bad = [...LIST.slice(0, 2), item("Who’ll win?", "2026-12-23T12:10:00Z", "2026-12-24T12:00:00Z")];
    await expect(startWithCallList(db, user, { groupName: "Flat", timeZone: "UTC", items: bad }, T0)).rejects.toThrow(/at least an hour/);
    await expect(startWithCallList(db, user, { groupName: "Flat", timeZone: "UTC", items: LIST.slice(0, 1) }, T0)).rejects.toThrow(/at least 2/);
    await expect(startWithCallList(db, user, { groupName: "Flat", timeZone: "UTC", items: [LIST[0], LIST[0]] }, T0)).rejects.toThrow(/the same/);
    expect(await myGroups(db, user)).toEqual([]);
  });

  it("a result can be up to a year after picks close, no more", async () => {
    const { user } = await signUp(db, "Eli");
    const far = [LIST[0], item("Who’ll retire first?", "2027-01-06T18:00:00Z", "2028-02-01T09:00:00Z")];
    await expect(startWithCallList(db, user, { groupName: "Flat", timeZone: "UTC", items: far }, T0)).rejects.toThrow(/within a year/);
  });

  it("an ordinary 'who' call still needs two people to choose from", async () => {
    const { user } = await signUp(db, "Fay");
    const { groupId } = await startWithCallList(db, user, { groupName: "Solo", timeZone: "UTC", items: LIST }, T0);
    await expect(createCall(db, user, groupId, { ...LIST[0], text: "Who’ll be late?" }, T0)).rejects.toThrow(/at least two people/);
  });
});
