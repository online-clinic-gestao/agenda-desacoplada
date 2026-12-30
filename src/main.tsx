// So' desenvolvimento (`yarn dev`): a pagina inteira com dados falsos, sem falar com a API.
import axios from "axios";
import { oneTimeResponse } from "./fake-data";
import "./register";

axios.defaults.adapter = async (config) => {
  await new Promise((pronto) => setTimeout(pronto, 600));
  const data = config.url?.includes("one-time-token") ? oneTimeResponse : {};
  return { data, status: 200, statusText: "OK", headers: {}, config };
};
