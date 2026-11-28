const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const RUBY_SNIPPET = `
    # React Native 0.88's SPM post_install flattens RNRive into PODS_CONFIGURATION_BUILD_DIR
    # and points the app xcconfigs at "\${PODS_CONFIGURATION_BUILD_DIR}/RNRive.modulemap".
    # Because RNRive.modulemap declares an umbrella header, placing it in the shared products
    # root makes Clang treat unclaimed XCFramework headers (such as Masko's dav1d/common.h)
    # as belonging to the C++ RNRive module. Point the aggregate xcconfigs back to RNRive's
    # scoped public headers directory instead.
    installer.aggregate_targets.each do |aggregate_target|
      aggregate_target.xcconfigs.each do |config_name, config_file|
        changed = false
        %w[OTHER_CFLAGS OTHER_SWIFT_FLAGS].each do |key|
          value = config_file.attributes[key]
          next unless value

          updated = value.gsub(
            '\${PODS_CONFIGURATION_BUILD_DIR}/RNRive.modulemap',
            '\${PODS_ROOT}/Headers/Public/RNRive/RNRive.modulemap'
          )
          if updated != value
            config_file.attributes[key] = updated
            changed = true
          end
        end
        config_file.save_as(aggregate_target.xcconfig_path(config_name)) if changed
      end
    end`;

function applyRNRiveModuleMapFix(podfileContents) {
  if (podfileContents.includes('Headers/Public/RNRive/RNRive.modulemap')) {
    return podfileContents;
  }

  // Insert at the end of the `post_install do |installer| ... end` block (right before `  end\nend`)
  const closingPostInstallRegex = /(\n  end\nend\s*)$/;
  if (closingPostInstallRegex.test(podfileContents)) {
    return podfileContents.replace(closingPostInstallRegex, `\n${RUBY_SNIPPET}$1`);
  }

  throw new Error('[withRNRiveModuleMapFix] Could not locate closing post_install block in Podfile');
}

module.exports = function withRNRiveModuleMapFix(config) {
  return withDangerousMod(config, [
    'ios',
    async (modConfig) => {
      const podfilePath = path.join(modConfig.modRequest.platformProjectRoot, 'Podfile');
      const contents = fs.readFileSync(podfilePath, 'utf8');
      const updated = applyRNRiveModuleMapFix(contents);
      if (updated !== contents) {
        fs.writeFileSync(podfilePath, updated, 'utf8');
      }
      return modConfig;
    },
  ]);
};

module.exports.applyRNRiveModuleMapFix = applyRNRiveModuleMapFix;
