import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const configPath = resolve('dist/staticwebapp.config.json');
const config = JSON.parse(await readFile(configPath, 'utf8'));
const issuer = process.env.JADWALIN_EXTERNAL_ID_ISSUER?.replace(/\/+$/, '');

if (issuer) {
  const parsedIssuer = new URL(issuer);
  if (parsedIssuer.protocol !== 'https:' || parsedIssuer.search || parsedIssuer.hash) {
    throw new Error('JADWALIN_EXTERNAL_ID_ISSUER must be an HTTPS issuer URL without query or fragment.');
  }

  config.auth = {
    identityProviders: {
      customOpenIdConnectProviders: {
        'entra-external-id': {
          registration: {
            clientIdSettingName: 'JADWALIN_EXTERNAL_ID_CLIENT_ID',
            clientCredential: {
              clientSecretSettingName: 'JADWALIN_EXTERNAL_ID_CLIENT_SECRET'
            },
            openIdConnectConfiguration: {
              wellKnownOpenIdConfiguration: `${issuer}/.well-known/openid-configuration`
            }
          },
          login: {
            nameClaimType: 'email',
            scopes: ['openid', 'profile', 'email']
          }
        }
      }
    }
  };
}

await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
