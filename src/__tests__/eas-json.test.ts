/**
 * @jest-environment node
 */
import easJson from '../../eas.json';

type Profile = {
  developmentClient?: boolean;
  distribution?: string;
  environment?: string;
  env?: Record<string, string>;
  withoutCredentials?: boolean;
  android?: { buildType?: string; withoutCredentials?: boolean };
};

const eas = easJson as unknown as { build: Record<string, Profile> };

describe('eas.json build profiles', () => {
  it('has exactly the four planned profiles', () => {
    expect(Object.keys(eas.build).sort()).toEqual(
      ['development', 'e2e-test', 'preview', 'production'].sort(),
    );
  });

  it.each([
    ['development', 'development'],
    ['preview', 'preview'],
    ['production', 'production'],
    ['e2e-test', 'e2e'],
  ])('%s sets APP_VARIANT=%s explicitly', (profile, variant) => {
    expect(eas.build[profile].env?.APP_VARIANT).toBe(variant);
  });

  it('development is an internal dev-client build', () => {
    expect(eas.build.development.developmentClient).toBe(true);
    expect(eas.build.development.distribution).toBe('internal');
  });

  it('preview is internal and not a dev client', () => {
    expect(eas.build.preview.distribution).toBe('internal');
    expect(eas.build.preview.developmentClient).not.toBe(true);
  });

  it('production is a store build, not a dev client', () => {
    expect(eas.build.production.developmentClient).not.toBe(true);
    expect(eas.build.production.distribution ?? 'store').toBe('store');
  });

  it('e2e-test is an Android APK built without credentials, not a dev client', () => {
    const e2e = eas.build['e2e-test'];
    expect(e2e.android?.buildType).toBe('apk');
    expect(e2e.withoutCredentials ?? e2e.android?.withoutCredentials).toBe(true);
    expect(e2e.developmentClient).not.toBe(true);
  });
});
