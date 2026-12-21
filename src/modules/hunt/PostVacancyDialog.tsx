"use client";
/** "Post a vacancy" dialog for makers (the prototype's huntNew / huntSave). */
import {useState} from "react";
import {Field, ModalFrame} from "@/ui";
import {closeModal, openModal, toast} from "@/core/store/ui";
import {nextCmsId, useCms} from "@/core/store/cms";
import {cx, dt} from "@/lib/format";
import {EMPLOYMENT, EXPERIENCE, MY_COMPANY} from "./data";

function PostVacancyDialog() {
  const [t, setT] = useState("");
  const [city, setCity] = useState("Urgut");
  const [type, setType] = useState("Full-time");
  const [sal, setSal] = useState("");
  const [exp, setExp] = useState("1–3 years");
  const [until, setUntil] = useState(dt(30));
  const [bad, setBad] = useState(false);

  const save = () => {
    const title = t.trim();
    if (!title) {
      setBad(true);
      return;
    }
    // ucode: POST /v2/items/vacancies (status "On moderation")
    useCms.getState().upsert("hunt", {
      id: nextCmsId("hunt"),
      t: title,
      co: MY_COMPANY,
      city,
      type,
      sal: sal || "By agreement",
      exp,
      d0: dt(0),
      until,
      st: "On moderation",
      cf: {},
    });
    closeModal();
    toast("Sent to moderation. It goes live after approval.");
  };

  return (
    <ModalFrame
      title="Post a vacancy"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={save}>
            Send to moderation
          </button>
        </>
      }>
      <div className="form">
        <Field label="Position" htmlFor="hv-t">
          <input
            className={cx("in", bad && "bad")}
            id="hv-t"
            type="text"
            value={t}
            onChange={(e) => {
              setT(e.target.value);
              setBad(false);
            }}
          />
        </Field>
        <Field label="City" htmlFor="hv-c">
          <input
            className="in"
            id="hv-c"
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </Field>
        <Field label="Employment" htmlFor="hv-ty">
          <select
            className="in"
            id="hv-ty"
            value={type}
            onChange={(e) => setType(e.target.value)}>
            {EMPLOYMENT.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Salary" htmlFor="hv-s">
          <input
            className="in"
            id="hv-s"
            type="text"
            value={sal}
            onChange={(e) => setSal(e.target.value)}
          />
        </Field>
        <Field label="Experience" htmlFor="hv-e">
          <select
            className="in"
            id="hv-e"
            value={exp}
            onChange={(e) => setExp(e.target.value)}>
            {EXPERIENCE.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Closes" htmlFor="hv-u">
          <input
            className="in"
            id="hv-u"
            type="date"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </Field>
      </div>
    </ModalFrame>
  );
}

export const openPostVacancy = () => openModal(<PostVacancyDialog />);
