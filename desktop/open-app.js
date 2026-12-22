import { APPS } from 'unkernel-page/apps/index.ts';
import { KW } from 'unkernel-page/kw.ts';
import { launch, unavailable } from 'unkernel-page/launcher.ts';

KW.openApp = async (id) => {
  if (id === undefined) return APPS.map((app) => `${app.id}: ${app.title}. ${app.desc}\n`).join('');
  const app = APPS.find((each) => each.id === id);
  const why = app ? unavailable(app) : 'there is no such app. open-app without a name lists them';
  if (why) throw new Error(`${id}: ${why}`);
  await launch(app);
};
