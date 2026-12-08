import { bn as errors } from './bn-errors';
import { bn as shell } from './bn-shell';
import { bn as pages } from './bn-pages';
import { bn as billing } from './bn-billing';
import { bn as content } from './bn-content';
import { bn as audit } from './bn-audit';
import { bn as integrations } from './bn-integrations';
import { bn as landing } from './bn-landing';
import { bn as menu } from './bn-menu';
import { bn as money } from './bn-money';
import { bn as services } from './bn-services';
import { bn as settings2 } from './bn-settings2';
import { bn as shell2 } from './bn-shell2';
import { bn as sky } from './bn-sky';
import { bn as team } from './bn-team';
import { bn as tutoring } from './bn-tutoring';
import { bn as version } from './bn-version';
import { bn as website } from './bn-website';
import { bn as knowledgeArea } from './bn-knowledge';
import { bn as communityArea } from './bn-community';
import { bn as shopArea } from './bn-shop';
import { bn as usersArea } from './bn-users';
import { bn as portalArea } from './bn-portal';
import { bn as connectArea } from './bn-connect';
import { bn as outreachArea } from './bn-outreach';
import { bn as exportArea } from './bn-export';
import { bn as keysArea } from './bn-keys';

export { AR } from './ar';

/** All Bangla dashboard strings (one file per area so they can be edited side by side). */
export const BN: Record<string, string> = { ...errors, ...shell, ...pages, ...billing, ...content, ...audit, ...integrations, ...landing, ...menu, ...money, ...services, ...settings2, ...shell2, ...sky, ...team, ...tutoring, ...version, ...website, ...knowledgeArea, ...communityArea, ...shopArea, ...usersArea, ...portalArea, ...connectArea, ...outreachArea, ...exportArea, ...keysArea };
