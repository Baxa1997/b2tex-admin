"use client";
/**
 * "Change password" in the profile menu: a signed-in person gives the current
 * password and a new one (POST /api/auth/password). Their other sessions end.
 */
import { useState } from "react";
import { ApiError, api, messageOf } from "@/core/api";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { ModalFrame } from "@/ui";
import { FormError } from "@/modules/companies/real";

export const openChangePassword = () => openModal(<ChangePasswordDialog />);

function ChangePasswordDialog() {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    if (!current) return setError(messageOf(new ApiError(400, "wrong_password")));
    if (password.length < 8) return setError(messageOf(new ApiError(400, "password_short")));
    if (password !== repeat) return setError("The two passwords are not the same.");
    setBusy(true);
    try {
      await api("/api/auth/password", { body: { current, password } });
      closeModal();
      toast("Password changed");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  const typing = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    setError("");
  };

  return (
    <ModalFrame
      title="Change password"
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={save}>
            Change password
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="cp-current">Current password</label>
          <input className="in" id="cp-current" type="password" autoComplete="current-password" maxLength={200} value={current} onChange={typing(setCurrent)} />
        </div>
        <div className="fld">
          <label htmlFor="cp-new">New password</label>
          <input className="in" id="cp-new" type="password" autoComplete="new-password" maxLength={200} value={password} onChange={typing(setPassword)} />
        </div>
        <div className="fld">
          <label htmlFor="cp-repeat">Repeat the password</label>
          <input className="in" id="cp-repeat" type="password" autoComplete="new-password" maxLength={200} value={repeat} onChange={typing(setRepeat)} />
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        At least 8 characters. You stay signed in here; every other browser signed in to your account is signed out.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}
