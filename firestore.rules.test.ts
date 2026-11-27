import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { SCHEMA_LIMITS, VALID_ID_REGEX } from './src/utils/cloudLogic';

interface BlueprintSchema {
  entities: Record<
    string,
    {
      properties: Record<string, { maxLength?: number }>;
      required: string[];
    }
  >;
  firestore: Record<string, unknown>;
}

const blueprint = JSON.parse(
  fs.readFileSync('firebase-blueprint.json', 'utf8')
) as BlueprintSchema;
const rulesText = fs.readFileSync('firestore.rules', 'utf8');

test('firestore.rules includes default-deny safety net and rules_version 2', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match\s*\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;/);
});

test('firestore.rules secures every collection declared in firebase-blueprint.json', () => {
  assert.ok(blueprint.firestore['/users/{userId}']);
  assert.ok(blueprint.firestore['/usernames/{usernameKey}']);
  assert.ok(blueprint.firestore['/folders/{folderId}']);
  assert.ok(blueprint.firestore['/files/{fileId}']);

  assert.match(rulesText, /match\s+\/users\/\{userId\}/);
  assert.match(rulesText, /match\s+\/usernames\/\{usernameKey\}/);
  assert.match(rulesText, /match\s+\/folders\/\{folderId\}/);
  assert.match(rulesText, /match\s+\/files\/\{fileId\}/);
});

test('Dirty Dozen rule guards exist in firestore.rules', () => {
  // 1 & 4: email_verified required
  assert.match(rulesText, /request\.auth\.token\.email_verified\s*==\s*true/);
  // 3: usernames forbids list; users restricts list strictly to verified admin isAdmin()
  assert.match(rulesText, /allow list:\s*if false;/);
  assert.match(rulesText, /allow list:\s*if isAdmin\(\);/);
  assert.match(
    rulesText,
    /function isAdmin\(\)\s*\{[\s\S]*request\.auth\.token\.email_verified\s*==\s*true[\s\S]*request\.auth\.token\.email\s*==\s*'mail\.hunterflash@gmail\.com'/
  );
  // 4b: username uniqueness guard (immutable update + ownsUsernameAfter)
  assert.match(rulesText, /ownsUsernameAfter/);
  assert.match(rulesText, /allow update:\s*if false;/);
  // 5: ban tamper & banned-user write protection
  assert.match(rulesText, /isCallerBanned\(\)/);
  assert.match(rulesText, /!\('isBanned' in incoming\(\)\)/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(\['isBanned', 'bannedAt', 'updatedAt'\]\)/);
  // 6: strict keys check via hasAll + hasOnly
  assert.match(rulesText, /data\.keys\(\)\.hasAll/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly/);
  // 7: ID poisoning regex
  assert.match(rulesText, /\^\[a-zA-Z0-9_\\\\-\]\+\$/);
  // 8 & 9: folder ownership gate
  assert.match(rulesText, /folderBelongsToUser/);
  // 11: server timestamp checks
  assert.match(rulesText, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  // 12: owner-or-admin scoped list queries
  assert.match(rulesText, /allow list:\s*if isSignedIn\(\) && \(resource\.data\.ownerId == request\.auth\.uid \|\| isAdmin\(\)\);/);
});

test('Blueprint maxLength constants stay synchronized with SCHEMA_LIMITS', () => {
  assert.equal(blueprint.entities.UserProfile.properties.username.maxLength, SCHEMA_LIMITS.USERNAME_MAX);
  assert.equal(blueprint.entities.UserProfile.properties.email.maxLength, SCHEMA_LIMITS.EMAIL_MAX);
  assert.equal(blueprint.entities.UserProfile.properties.phone.maxLength, SCHEMA_LIMITS.PHONE_MAX);
  assert.equal(blueprint.entities.CloudFolder.properties.name.maxLength, SCHEMA_LIMITS.FOLDER_NAME_MAX);
  assert.equal(blueprint.entities.CloudFile.properties.name.maxLength, SCHEMA_LIMITS.FILE_NAME_MAX);
  assert.equal(VALID_ID_REGEX.test('bad$id'), false);
  assert.equal(VALID_ID_REGEX.test('good_id-1'), true);
});
