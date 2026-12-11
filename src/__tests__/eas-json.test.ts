/**
 * @jest-environment node
 */
import easJson from '../../eas.json';

type Profile = {
  extends?: string;
  developmentClient?: boolean;
  autoIncrement?: boolean;
  distribution?: string;
  environment?: string;
  env?: Record<string, string>;
  withoutCredentials?: boolean;
  android?: { buildType?: string; withoutCredentials?: boolean };
  ios?: { simulator?: boolean };
};

const eas = easJson as unknown as {
  build: Record<string, Profile>;
  submit: Record<string, unknown>;
};

describe('eas.json build profiles', () => {
  it('has exactly the planned profiles', () => {
    expect(Object.keys(eas.build).sort()).toEqual(
      ['development', 'e2e-test', 'ios-simulator', 'preview', 'production', 'testflight'].sort(),
    );
  });

  it.each([
    ['development', 'development'],
    ['preview', 'preview'],
    ['production', 'production'],
    ['e2e-test', 'e2e'],
    ['ios-simulator', 'preview'],
    ['testflight', 'preview'],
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

  it('ios-simulator is a preview build for the iOS simulator (Appetize), not a dev client', () => {
    const sim = eas.build['ios-simulator'];
    expect(sim.extends).toBe('preview');
    expect(sim.ios?.simulator).toBe(true);
    expect(sim.developmentClient).not.toBe(true);
    expect(sim.environment ?? eas.build.preview.environment).toBe('preview');
  });

  it('testflight is a store build of the preview identity on the preview environment (6.1e)', () => {
    const tf = eas.build.testflight;
    expect(tf.distribution).toBe('store');
    expect(tf.environment).toBe('preview');
    expect(tf.developmentClient).not.toBe(true);
    expect(tf.autoIncrement).toBe(true);
    expect(tf.extends).toBeUndefined();
    // Submit loads app.config.ts without the build env (it would fall back to the dev
    // identity), so the App Store Connect app is pinned by ID: "Grow365 Preview".
    expect(eas.submit.testflight).toEqual({ ios: { ascAppId: '6845868042' } });
  });

  it('e2e-test is an Android APK built without credentials, not a dev client', () => {
    const e2e = eas.build['e2e-test'];
    expect(e2e.android?.buildType).toBe('apk');
    expect(e2e.withoutCredentials ?? e2e.android?.withoutCredentials).toBe(true);
    expect(e2e.developmentClient).not.toBe(true);
  });
});
