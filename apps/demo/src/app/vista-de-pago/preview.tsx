"use client";

import { PagaqrCheckout } from "@pagaqr/checkout-react";
import { useId, useState } from "react";
import { type Scenario, SCENARIOS, scenarioFetch } from "./preview-double";

function ScenarioCheckout({ scenario }: { scenario: Scenario }) {
  const [fetchDouble] = useState(() => scenarioFetch(scenario));
  return (
    <PagaqrCheckout
      orderId="AbCdEfGhIjKlMnOpQrStUv"
      orderVersion={1}
      merchantName="Café Origen S.A. de C.V."
      totalCentavos={29950}
      basePath="/vista-de-pago/api"
      fetch={fetchDouble}
    />
  );
}

export function PaymentPreview() {
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0);
  const selectId = useId();
  const scenario = SCENARIOS[index] ?? SCENARIOS[0];
  return (
    <div className="preview">
      <div className="preview-controls">
        <label htmlFor={selectId}>Escenario</label>
        <select id={selectId} value={index} onChange={(event) => setIndex(Number(event.target.value))}>
          {SCENARIOS.map((item, position) => (
            <option key={item.label} value={position}>
              {item.label}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-soft" onClick={() => setRun((n) => n + 1)}>
          Reiniciar
        </button>
      </div>
      {scenario ? <ScenarioCheckout key={`${index}:${run}`} scenario={scenario} /> : null}
    </div>
  );
}
