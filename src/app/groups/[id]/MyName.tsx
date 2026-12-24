"use client";

import { useState } from "react";
import { Sheet } from "../../components/Sheet";
import { correctMyNameAction } from "../../actions";
import { ActionForm, Submit } from "../../ui";

export function MyName({ groupId, name, claim, choices }: {
  groupId: string; name: string; claim: string; choices: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const fields = (
    <>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="claim" value={claim} />
    </>
  );
  return (
    <div className="my-name">
      <span>Playing as <strong>{name}</strong></span>
      <button type="button" className="link" onClick={() => setOpen(true)}>Wrong name?</button>
      <Sheet key={claim} title="Choose your name" open={open} onClose={() => setOpen(false)}>
        {(close) => (
          <div className="stack who-joins">
            <p>Choose your own name to release <strong>{name}</strong>. Hidden questions and results stay hidden. After your first answer, only the admin can reset your name.</p>
            {choices.length > 0 ? (
              <ActionForm action={correctMyNameAction}>
                {fields}
                <div className="join-options">
                  {choices.map((p) => (
                    <button type="submit" key={p.id} name="placeId" value={p.id}>
                      <span>Play as {p.name}</span><span aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
              </ActionForm>
            ) : <p className="small muted">All other names are taken. If someone picked yours, ask the admin to reset it.</p>}
            <details open={!choices.length}>
              <summary>My name isn’t listed</summary>
              <ActionForm action={correctMyNameAction}>
                {fields}
                <label htmlFor="revised-name">Your name in this group</label>
                <input type="text" id="revised-name" name="displayName" required maxLength={30} />
                <p className="small muted">This releases {name}. You’ll need the admin’s approval to play again.</p>
                <Submit variant="secondary">Request approval</Submit>
              </ActionForm>
            </details>
            <button type="button" className="link" onClick={close}>Cancel</button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
