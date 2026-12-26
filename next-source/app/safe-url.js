import {assetId,assetUrl} from './media-assets';

const allowed=/^(https?:\/\/|blob:https?:\/\/|\/api\/media\/|\/documents\/|\/(?:PR_Portfolio\/)?ai-game\/[a-z0-9-]+\.(?:png|webp|svg)$|\/PR_Portfolio\/assets\/media\/|data:(?:image\/(?:png|jpeg|webp|gif)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet);base64,)/i;
export const safeUrl=value=>assetId(value)?assetUrl(value):typeof value==='string'&&allowed.test(value)?value:'';
