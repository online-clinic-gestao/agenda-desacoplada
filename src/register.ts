import React from "react";
import ReactDOM from "react-dom/client";
import reactToWebComponent from "react-to-webcomponent";
import MainApp from "./App";
import AgendaClinica from "./AgendaClinica";

// Registra como Web Component
const App = reactToWebComponent(MainApp, React, ReactDOM, {
  props: {
    logo_url: "string",
    authorization_endpoint: "string",
    environment: "string",
    development_endpoint: "string",
    api_key: "string",
    doctor_id: "string",
    clinic_id: "string",
    brand_color: "string",
    clinic_name: "string",
    doctor_name: "string",
    doctor_specialty: "string",
    doctor_photo: "string",
  },
});
customElements.define("decoupled-agenda", App);

// Pagina inteira da clinica (topo, lista de medicos e agendamento), com os dados lidos do
// <script type="application/json" id="cliente"> da pagina.
customElements.define(
  "agenda-clinica",
  reactToWebComponent(AgendaClinica, React, ReactDOM, { props: { dados_id: "string" } })
);
