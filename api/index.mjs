import { buildApp } from "../apps/api/dist/app.js";

let appPromise = null;

async function getApp() {
  if (!appPromise) {
    appPromise = buildApp({ logger: false })
      .then(async (app) => {
        await app.ready();
        return app;
      })
      .catch((err) => {
        appPromise = null;
        throw err;
      });
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  await new Promise((resolve) => {
    const done = () => {
      res.off("finish", done);
      res.off("close", done);
      res.off("error", done);
      resolve();
    };
    res.once("finish", done);
    res.once("close", done);
    res.once("error", done);
    app.server.emit("request", req, res);
  });
}
