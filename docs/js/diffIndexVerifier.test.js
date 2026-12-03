/**
 * Unit Tests for Diff Index Verifier
 *
 * Run with: node js/diffIndexVerifier.test.js
 */

const { validateDiffIndex } = require('./diffIndexVerifier.js');

// Simple test framework
class TestRunner {
    constructor() {
        this.tests = [];
        this.passed = 0;
        this.failed = 0;
    }

    test(name, testFn) {
        this.tests.push({ name, testFn });
    }

    assertEqual(actual, expected, message = '') {
        if (JSON.stringify(actual) === JSON.stringify(expected)) {
            return true;
        } else {
            throw new Error(`Assertion failed ${message}:
Expected: ${JSON.stringify(expected, null, 2)}
Actual: ${JSON.stringify(actual, null, 2)}`);
        }
    }

    async run() {
        console.log('🧪 Running Diff Index Verifier Tests...\n');

        for (const { name, testFn } of this.tests) {
            try {
                await testFn.call(this);
                console.log(`✅ ${name}`);
                this.passed++;
            } catch (error) {
                console.log(`❌ ${name}`);
                console.log(`   Error: ${error.message}\n`);
                this.failed++;
            }
        }

        console.log(`\n📊 Test Results: ${this.passed} passed, ${this.failed} failed`);

        if (this.failed > 0) {
            process.exit(1);
        }
    }
}

// Test Suite
const runner = new TestRunner();

runner.test('validateFacetConfig should FAIL when facets.secure is "secure"', function() {
    // Arrange
    const input = {
        "damAssetLucene": {
            "facets": {
                "secure": "secure"
            }
        }
    };

    // Act
    const lines = validateDiffIndex(input);

    // Assert
    const facetLines = lines.filter(l => l.startsWith('validateFacetConfig'));
    this.assertEqual(facetLines, [
        'validateFacetConfig: FAIL "damAssetLucene" — facets.secure must not be "secure"; use "insecure" or "statistical" instead to ensure facets are fast.'
    ], 'Should fail validateFacetConfig when facets.secure is set to the literal value "secure"');
});

runner.test('validateFacetConfig should PASS when facets.secure is a different value', function() {
    // Arrange
    const insecureInput = {
        "damAssetLucene": {
            "facets": {
                "secure": "insecure"
            }
        }
    };
    const statisticalInput = {
        "damAssetLucene": {
            "facets": {
                "secure": "statistical"
            }
        }
    };

    // Act
    const insecureLines = validateDiffIndex(insecureInput).filter(l => l.startsWith('validateFacetConfig'));
    const statisticalLines = validateDiffIndex(statisticalInput).filter(l => l.startsWith('validateFacetConfig'));

    // Assert
    this.assertEqual(insecureLines, ['validateFacetConfig: OK'], 'Should pass when facets.secure is "insecure"');
    this.assertEqual(statisticalLines, ['validateFacetConfig: OK'], 'Should pass when facets.secure is "statistical"');
});

runner.test('verifyName should FAIL when name contains a dash or slash', function() {
    for (const name of ['acme.pageProperty-1-custom-1', 'acme/test']) {
        const lines = validateDiffIndex({ [name]: {} }).filter(l => l.startsWith('verifyName'));
        this.assertEqual(lines, [`verifyName: FAIL "${name}" — name must not contain dashes (-) or slashes (/)`], `for "${name}"`);
    }
});

runner.test('verifyName should PASS for valid names', function() {
    for (const name of ['acme.pageProperty', 'damAssetLucene']) {
        const lines = validateDiffIndex({ [name]: {} }).filter(l => l.startsWith('verifyName'));
        this.assertEqual(lines, ['verifyName: OK'], `for "${name}"`);
    }
});

runner.test('empty index fragments should PASS without non-empty validation', function() {
    const lines = validateDiffIndex({ "damAssetLucene": {} });

    this.assertEqual(lines.filter(l => l.includes(': FAIL')), []);
    this.assertEqual(lines.filter(l => l.startsWith('validateNonEmpty')), []);
});

runner.test('empty analyzer filter nodes should PASS without non-empty validation', function() {
    const input = {
        "damAssetLucene": {
            "deprecated": true,
            "indexRules": {
                "dam:Asset": {
                    "properties": {
                        "testing": {
                            "useInSuggest": true,
                            "facets": true,
                            "name": "jcr:content/metadata/test",
                            "propertyIndex": true
                        }
                    }
                }
            },
            "suggestions": {
                "suggestUpdateFrequencyMinutes": 1
            },
            "analyzers": {
                "default": {
                    "tokenizer": {
                        "name": "Standard"
                    },
                    "filters": {
                        "LowerCase": {},
                        "WordDelimiter": {},
                        "PorterStem": {},
                        "Synonym": {
                            "ignoreCase": true,
                            "synonyms": "synonym.txt",
                            "synonym.txt": {
                                "jcr:primaryType": "nt:file",
                                "jcr:content": {
                                    "jcr:data": ":file:synonym.txt",
                                    "jcr:mimeType": "text/plain",
                                    "jcr:primaryType": "nt:resource"
                                }
                            }
                        }
                    }
                }
            }
        }
    };
    const lines = validateDiffIndex(input);

    this.assertEqual(lines.filter(l => l.includes(': FAIL')), []);
    this.assertEqual(lines.filter(l => l.startsWith('validateNonEmpty')), []);
});

function validTikaConfig() {
    return {
        'config.xml': {
            'jcr:primaryType': 'nt:file',
            'jcr:content': {
                'jcr:primaryType': 'nt:resource',
                'jcr:data': ':blobId:customData',
                'jcr:lastModifiedBy': 'anotherUser',
                'jcr:mimeType': 'text/xml'
            }
        }
    };
}

const tikaConfigExample = validateDiffIndex({ 'acme.test': { aggregates: { 'dam:Asset': {} } } })
    .find(l => l.startsWith('validateTikaConfig: FAIL')).split('\n').slice(1).join('\n');

runner.test('validateTikaConfig should PASS valid direct configurations for custom and existing indexes', function() {
    for (const name of ['acme.test', 'damAssetLucene']) {
        const lines = validateDiffIndex({
            [name]: {
                tika: validTikaConfig(),
                aggregates: { 'dam:Asset': {} }
            }
        }).filter(l => l.startsWith('validateTikaConfig'));
        this.assertEqual(lines, ['validateTikaConfig: OK'], `for "${name}"`);
    }
});

runner.test('validateTikaConfig should FAIL missing or non-object configuration nodes', function() {
    for (const path of [[], ['config.xml'], ['config.xml', 'jcr:content']]) {
        for (const value of [undefined, null, [], 'invalid', 1, true]) {
            const idx = { tika: validTikaConfig() };
            const keys = ['tika', ...path];
            const parent = keys.slice(0, -1).reduce((node, key) => node[key], idx);
            const key = keys[keys.length - 1];
            if (value === undefined) {
                if (path.length === 0) continue;
                delete parent[key];
            } else {
                parent[key] = value;
            }
            const lines = validateDiffIndex({ damAssetLucene: idx })
                .filter(l => l.startsWith('validateTikaConfig'));
            this.assertEqual(lines, [
                `validateTikaConfig: FAIL "damAssetLucene" — ${keys.join('/')} must be an object\n${tikaConfigExample}`
            ], `for ${keys.join('/')} = ${JSON.stringify(value)}`);
        }
    }
});

runner.test('validateTikaConfig should FAIL missing required properties and incorrect fixed values', function() {
    const cases = [
        { path: ['config.xml', 'jcr:primaryType'], expected: 'nt:file' },
        { path: ['config.xml', 'jcr:content', 'jcr:primaryType'], expected: 'nt:resource' },
        { path: ['config.xml', 'jcr:content', 'jcr:data'] },
        { path: ['config.xml', 'jcr:content', 'jcr:lastModifiedBy'] },
        { path: ['config.xml', 'jcr:content', 'jcr:mimeType'], expected: 'text/xml' }
    ];
    for (const { path, expected } of cases) {
        for (const value of expected ? [undefined, 'wrong', null, [], {}] : [undefined]) {
            const tika = validTikaConfig();
            const parent = path.slice(0, -1).reduce((node, key) => node[key], tika);
            const key = path[path.length - 1];
            if (value === undefined) delete parent[key];
            else parent[key] = value;
            const lines = validateDiffIndex({ 'acme.test': { tika } })
                .filter(l => l.startsWith('validateTikaConfig'));
            const requirement = expected ? `must be "${expected}"` : 'is required';
            this.assertEqual(lines, [
                `validateTikaConfig: FAIL "acme.test" — tika/${path.join('/')} ${requirement}\n${tikaConfigExample}`
            ], `for ${path.join('/')} = ${JSON.stringify(value)}`);
        }
    }
});

runner.test('validateTikaConfig should allow varying data and lastModifiedBy values and extra keys', function() {
    const tika = validTikaConfig();
    tika.maxExtractLength = 10000;
    tika['config.xml']['jcr:content']['jcr:data'] = ':file:config.xml';
    tika['config.xml']['jcr:content']['jcr:lastModifiedBy'] = 'customUser';
    const lines = validateDiffIndex({ 'acme.test': { tika } })
        .filter(l => l.startsWith('validateTikaConfig'));
    this.assertEqual(lines, ['validateTikaConfig: OK']);
});

runner.test('validateTikaConfig should ignore nested properties and aggregates named tika', function() {
    const lines = validateDiffIndex({
        'acme.test': {
            indexRules: { 'nt:base': { properties: { tika: {} } } },
            aggregates: { tika: {} }
        }
    }).filter(l => l.startsWith('validateTikaConfig'));
    this.assertEqual(lines, ['validateTikaConfig: OK']);
});

runner.test('validateTikaConfig should preserve the missing configuration rule', function() {
    for (const type of ['dam:Asset', 'nt:unstructured', 'cq:Template']) {
        const lines = validateDiffIndex({ 'acme.test': { aggregates: { [type]: {} } } })
            .filter(l => l.startsWith('validateTikaConfig'));
        this.assertEqual(lines.length, 1);
        this.assertEqual(lines[0].startsWith('validateTikaConfig: FAIL "acme.test"'), true);
        this.assertEqual(lines[0].includes('Use the following Tika configuration:'), true);
    }
    const lines = validateDiffIndex({ damAssetLucene: { aggregates: { 'dam:Asset': {} } } })
        .filter(l => l.startsWith('validateTikaConfig'));
    this.assertEqual(lines, ['validateTikaConfig: OK']);
});

runner.test('validateDoubleProperties should FAIL typed strings at documented Double property locations', function() {
    const cases = [
        { definition: { costPerExecution: '{Double}2.0' }, path: 'costPerExecution', property: 'costPerExecution' },
        { definition: { costPerEntry: '{Double}0.5' }, path: 'costPerEntry', property: 'costPerEntry' },
        {
            definition: { indexRules: { 'dam:Asset': { properties: { title: { boost: '{Double}2.0' } } } } },
            path: 'indexRules/dam:Asset/properties/title/boost',
            property: 'boost'
        }
    ];
    for (const name of ['acme.test', 'damAssetLucene']) {
        for (const { definition, path, property } of cases) {
            const lines = validateDiffIndex({ [name]: definition })
                .filter(l => l.startsWith('validateDoubleProperties'));
            this.assertEqual(lines, [
                `validateDoubleProperties: FAIL "${name}" — ${path} must be a JSON number without the "{Double}" prefix (for example, "${property}": 2.0)`
            ]);
        }
    }
});

runner.test('validateDoubleProperties should PASS native JSON numbers', function() {
    for (const value of [0, 2.0, 0.5, -0.5, 1e-3]) {
        const lines = validateDiffIndex({
            damAssetLucene: {
                costPerExecution: value,
                costPerEntry: value,
                indexRules: { 'dam:Asset': { properties: { title: { boost: value } } } }
            }
        }).filter(l => l.startsWith('validateDoubleProperties'));
        this.assertEqual(lines, ['validateDoubleProperties: OK'], `for ${value}`);
    }
});

runner.test('validateDoubleProperties should report all offending properties and indexes', function() {
    const lines = validateDiffIndex({
        'acme.test': { costPerEntry: '{Double}0.5', costPerExecution: '{Double}1.0' },
        damAssetLucene: {
            indexRules: {
                'dam:Asset': { properties: { title: { boost: '{Double}2.0' }, description: { boost: '{Double}1.5' } } },
                'nt:base': { properties: { text: { boost: '{Double}3.0' } } }
            }
        }
    }).filter(l => l.startsWith('validateDoubleProperties'));
    this.assertEqual(lines.length, 2);
    this.assertEqual(lines.every(l => l.startsWith('validateDoubleProperties: FAIL')), true);
    for (const property of ['costPerExecution', 'costPerEntry']) {
        this.assertEqual(lines[0].includes(`${property} must be a JSON number`), true);
    }
    for (const path of ['dam:Asset/properties/title', 'dam:Asset/properties/description', 'nt:base/properties/text']) {
        this.assertEqual(lines[1].includes(`indexRules/${path}/boost must be a JSON number`), true);
    }
});

runner.test('validateDoubleProperties should ignore unrelated strings and nodes with matching names', function() {
    const lines = validateDiffIndex({
        damAssetLucene: {
            analyzers: { default: { filters: { Custom: { boost: '{Double}2.0', costPerEntry: '{Double}1.0' } } } },
            indexRules: {
                'nt:base': {
                    properties: {
                        boost: { name: '{Double}2.0', type: 'Double' },
                        costPerExecution: { name: 'costPerExecution', propertyIndex: true },
                        confidence: { name: 'confidence', type: 'Double' },
                        title: { boost: '2.0' }
                    }
                }
            }
        }
    }).filter(l => l.startsWith('validateDoubleProperties'));
    this.assertEqual(lines, ['validateDoubleProperties: OK']);
});

// Run the tests
if (require.main === module) {
    runner.run().catch(console.error);
}

module.exports = { TestRunner };
