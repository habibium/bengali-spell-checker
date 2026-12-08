const HOMEPAGE = "https://github.com/habibium/bengali-spell-checker";
const NAME = "Bengali Spell Checker (bn_BD)";
const SUMMARY =
  "Bengali (Bangla) spelling dictionary following Bangla Academy rules, with names, loanwords and common older spellings.";

export function oxtManifest(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="http://openoffice.org/2001/manifest">
  <manifest:file-entry manifest:media-type="application/vnd.sun.star.configuration-data" manifest:full-path="dictionaries.xcu"/>
</manifest:manifest>
`;
}

export function oxtDescription(version: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<description xmlns="http://openoffice.org/extensions/description/2006"
  xmlns:d="http://openoffice.org/extensions/description/2006"
  xmlns:l="http://libreoffice.org/extensions/description/2011"
  xmlns:xlink="http://www.w3.org/1999/xlink">
  <identifier value="io.github.habibium.bengali-spell-checker.bn-BD"/>
  <version value="${version}"/>
  <display-name>
    <name lang="en">${NAME}</name>
  </display-name>
  <publisher>
    <name xlink:href="${HOMEPAGE}" lang="en">Bengali Spell Checker</name>
  </publisher>
  <extension-description>
    <src xlink:href="README.txt" lang="en"/>
  </extension-description>
  <platform value="all"/>
  <dependencies>
    <l:LibreOffice-minimal-version value="7.0" d:name="LibreOffice 7.0"/>
  </dependencies>
</description>
`;
}

// The node name differs from LibreOffice's bundled HunSpellDic_bn_BD so neither replaces the other.
export function oxtDictionaries(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<oor:component-data xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" oor:name="Linguistic" oor:package="org.openoffice.Office">
  <node oor:name="ServiceManager">
    <node oor:name="Dictionaries">
      <node oor:name="HunSpellDic_bn_BD_bengali_spell_checker" oor:op="fuse">
        <prop oor:name="Locations" oor:type="oor:string-list">
          <value>%origin%/dictionaries/bn_BD.aff %origin%/dictionaries/bn_BD.dic</value>
        </prop>
        <prop oor:name="Format" oor:type="xs:string">
          <value>DICT_SPELL</value>
        </prop>
        <prop oor:name="Locales" oor:type="oor:string-list">
          <value>bn-BD bn-IN</value>
        </prop>
      </node>
    </node>
  </node>
</oor:component-data>
`;
}

// AMO sets dictionary compatibility itself and exempts dictionaries from data_collection_permissions.
export function firefoxManifest(version: string): string {
  const manifest = {
    manifest_version: 2,
    name: NAME,
    version,
    description: SUMMARY,
    homepage_url: HOMEPAGE,
    browser_specific_settings: {
      gecko: { id: "bn-BD@bengali-spell-checker.habibium.github.io" },
    },
    dictionaries: { "bn-BD": "dictionaries/bn_BD.dic" },
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
