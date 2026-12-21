"use client";
/** "Add stock card" dialog of the maker's Stock Place (the prototype's addstock / stocksave). */
import { useRef, useState } from "react";
import { ModalFrame } from "@/ui";
import { closeModal, toast } from "@/core/store/ui";
import { DIRS } from "@/data/reference";
import { useStock } from "./store";

const UNITS = ["m", "kg", "pcs", "sets"];

export function AddStockDialog() {
  const addCard = useStock((s) => s.addCard);
  const [n, setN] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState(UNITS[0]);
  const [price, setPrice] = useState("");
  const [moq, setMoq] = useState("");
  const [cat, setCat] = useState(DIRS[0][1]);
  const nameRef = useRef<HTMLInputElement>(null);

  const save = () => {
    const name = n.trim();
    if (!name) {
      nameRef.current?.focus();
      return;
    }
    addCard({ n: name, qty: qty.trim(), unit, price: price.trim(), moq: moq.trim(), cat });
    closeModal();
    toast("Card sent to moderation");
  };

  return (
    <ModalFrame
      title="Add stock card"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={save}>
            Pay placement and send
          </button>
        </>
      }
    >
      <div className="note" style={{ marginBottom: 14 }}>
        Placement is paid per card. Photos are checked by a moderator before publishing.
      </div>
      <div className="form">
        <div className="fld w">
          <label htmlFor="sn">
            Product name <em>*</em>
          </label>
          <input ref={nameRef} className="in" id="sn" placeholder="e.g. Cotton poplin, white" value={n} onChange={(e) => setN(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="sq2">
            Quantity in stock <em>*</em>
          </label>
          <input className="in" id="sq2" placeholder="1,200" value={qty} onChange={(e) => setQty(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="su">Unit</label>
          <select className="in" id="su" value={unit} onChange={(e) => setUnit(e.target.value)}>
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
        <div className="fld">
          <label htmlFor="sp2">
            Price per unit, USD <em>*</em>
          </label>
          <input className="in" id="sp2" placeholder="3.20" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="sm2">Minimum order</label>
          <input className="in" id="sm2" placeholder="100" value={moq} onChange={(e) => setMoq(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="scat">Category</label>
          <select className="in" id="scat" value={cat} onChange={(e) => setCat(e.target.value)}>
            {DIRS.map((d) => (
              <option key={d[0]} value={d[1]}>
                {d[1]}
              </option>
            ))}
          </select>
        </div>
        <div className="fld">
          <label htmlFor="sph">
            Photos <em>*</em>
          </label>
          <input className="in" id="sph" type="file" multiple accept="image/*" />
        </div>
      </div>
    </ModalFrame>
  );
}
