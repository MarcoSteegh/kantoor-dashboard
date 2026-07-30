using System.Text.Json;
using System.Globalization;

namespace FolderMaker.WinForms;

internal sealed record TemplateLoadResult(IReadOnlyList<string> Paths, string? WarningMessage);

internal sealed class TemplateService : ITemplateProvider
{
    public const string BusinessProfile = "business";
    public const string PrivateProfile = "private";

    private readonly string _templateFilePath;
    private readonly string? _fallbackTemplateFilePath;
    private readonly IReadOnlyList<string> _businessFallback = new List<string>
    {
        "{year}/01 - Jaardossier/J1 - VPB",
        "{year}/01 - Jaardossier/J2 - Jaarrekeningdossier",
        "{year}/01 - Jaardossier/J3 - Loonadministratie",
        "{year}/01 - Jaardossier/J4 - BTW en administratie",
        "{year}/01 - Jaardossier/J5 - Periodeverslaggeving",
        "{year}/01 - Jaardossier/J6 - KvK, AV, dividend",
        "{year}/02 - IB-dossier/I1 - IB man",
        "{year}/02 - IB-dossier/I2 - IB vrouw",
        "{year}/02 - IB-dossier/I3 - Gezamenlijke vermogensbestanddelen",
        "{year}/02 - IB-dossier/I4 - Inkomensafhankelijke toeslagen",
        "{year}/02 - IB-dossier/I5 - Overige",
        "{year}/03 - Aantekeningen",
        "{year}/04 - Advies",
        "Permanent dossier/P1 - Basisgegevens",
        "Permanent dossier/P2 - Onroerende zaken",
        "Permanent dossier/P3 - Financiering",
        "Permanent dossier/P4 - Statuten, aktes, samenwerking",
        "Permanent dossier/P5 - Belastingdienst",
        "Permanent dossier/P6 - Verzekeringen",
        "Permanent dossier/P7 - Pensioen",
        "Permanent dossier/P8 - Huwelijksgoederen en erfrecht",
        "Permanent dossier/P9 - Salarissen",
        "Permanent dossier/P10 - Auto",
        "Permanent dossier/P11 - Diversen",
    };
    private readonly IReadOnlyList<string> _privateFallback = new List<string>
    {
        "{year}/I1 - IB man",
        "{year}/I2 - IB vrouw",
        "{year}/I3 - Gezamenlijke vermogensbestanddelen",
        "{year}/I4 - Inkomensafhankelijke toeslagen",
        "{year}/I5 - Overige",
        "Permanent dossier/P1 - Basisgegevens",
        "Permanent dossier/P2 - Onroerende zaken",
        "Permanent dossier/P3 - Financiering",
        "Permanent dossier/P4 - Statuten, aktes, samenwerking",
        "Permanent dossier/P5 - Belastingdienst",
        "Permanent dossier/P6 - Verzekeringen",
        "Permanent dossier/P7 - Pensioen",
        "Permanent dossier/P8 - Huwelijksgoederen en erfrecht",
        "Permanent dossier/P9 - Diversen",
    };
    private static readonly IReadOnlyList<string> _businessSample = new List<string>
    {
        "{year}/01 - Jaardossier/J1 - VPB",
        "{year}/01 - Jaardossier/J2 - ADV-dossier",
        "{year}/03 - Aantekeningen",
        "Permanent dossier/P1 - Basisgegevens"
    };
    private static readonly IReadOnlyList<string> _privateSample = new List<string>
    {
        "{year}/I1 - IB man",
        "{year}/I2 - IB vrouw",
        "{year}/I5 - Overige",
        "Permanent dossier/P1 - Basisgegevens"
    };

    public TemplateService(string templateFilePath)
        : this(templateFilePath, null)
    {
    }

    public TemplateService(string templateFilePath, string? fallbackTemplateFilePath)
    {
        _templateFilePath = templateFilePath;
        _fallbackTemplateFilePath = string.IsNullOrWhiteSpace(fallbackTemplateFilePath)
            ? null
            : fallbackTemplateFilePath;
    }

    public string? UserTemplateFilePath => _fallbackTemplateFilePath is null ? null : _templateFilePath;
    public string? DefaultTemplateFilePath => _fallbackTemplateFilePath;

    public TemplateLoadResult GetTemplate(string profileKey)
    {
        var normalizedProfile = NormalizeProfile(profileKey);
        var warnings = new List<string>();

        var userTemplateResult = TryLoadTemplateFromFile(_templateFilePath, normalizedProfile);
        if (userTemplateResult.Paths.Count > 0)
        {
            return userTemplateResult;
        }

        if (!string.IsNullOrWhiteSpace(userTemplateResult.WarningMessage))
        {
            warnings.Add(userTemplateResult.WarningMessage);
        }

        if (!string.IsNullOrWhiteSpace(_fallbackTemplateFilePath))
        {
            var fallbackTemplateResult = TryLoadTemplateFromFile(_fallbackTemplateFilePath!, normalizedProfile);
            if (fallbackTemplateResult.Paths.Count > 0)
            {
                var mergedWarning = MergeWarnings(warnings, fallbackTemplateResult.WarningMessage);
                return new TemplateLoadResult(fallbackTemplateResult.Paths, mergedWarning);
            }

            if (!string.IsNullOrWhiteSpace(fallbackTemplateResult.WarningMessage))
            {
                warnings.Add(fallbackTemplateResult.WarningMessage);
            }
        }

        warnings.Add("Interne standaardtemplate wordt gebruikt.");
        return new TemplateLoadResult(GetFallback(normalizedProfile), string.Join(" ", warnings));
    }

    public string? EnsureUserTemplateInitialized()
    {
        if (string.IsNullOrWhiteSpace(UserTemplateFilePath))
        {
            return null;
        }

        if (File.Exists(UserTemplateFilePath))
        {
            return null;
        }

        try
        {
            var directory = Path.GetDirectoryName(UserTemplateFilePath);
            if (!string.IsNullOrWhiteSpace(directory))
            {
                Directory.CreateDirectory(directory);
            }

            if (!string.IsNullOrWhiteSpace(DefaultTemplateFilePath) && File.Exists(DefaultTemplateFilePath))
            {
                File.Copy(DefaultTemplateFilePath, UserTemplateFilePath, overwrite: false);
            }
            else
            {
                WriteFallbackTemplateFile(UserTemplateFilePath);
            }

            return $"Persoonlijke template aangemaakt op: {UserTemplateFilePath}";
        }
        catch (Exception ex)
        {
            return $"Persoonlijke template kon niet aangemaakt worden ({ex.Message}).";
        }
    }

    public string? ResetUserTemplateToDefault()
    {
        if (string.IsNullOrWhiteSpace(UserTemplateFilePath))
        {
            return null;
        }

        try
        {
            var directory = Path.GetDirectoryName(UserTemplateFilePath);
            if (!string.IsNullOrWhiteSpace(directory))
            {
                Directory.CreateDirectory(directory);
            }

            if (!string.IsNullOrWhiteSpace(DefaultTemplateFilePath) && File.Exists(DefaultTemplateFilePath))
            {
                File.Copy(DefaultTemplateFilePath, UserTemplateFilePath, overwrite: true);
            }
            else
            {
                WriteFallbackTemplateFile(UserTemplateFilePath);
            }

            return $"Persoonlijke template is hersteld: {UserTemplateFilePath}";
        }
        catch (Exception ex)
        {
            return $"Persoonlijke template kon niet hersteld worden ({ex.Message}).";
        }
    }

    public bool TryValidateUserTemplateJson(out string? errorMessage)
    {
        errorMessage = null;

        if (string.IsNullOrWhiteSpace(UserTemplateFilePath) || !File.Exists(UserTemplateFilePath))
        {
            return true;
        }

        try
        {
            using var stream = File.OpenRead(UserTemplateFilePath);
            using var document = JsonDocument.Parse(stream);

            if (document.RootElement.ValueKind is not (JsonValueKind.Object or JsonValueKind.Array))
            {
                errorMessage = "Template JSON moet een object met profielen of een lijst met paden zijn.";
                return false;
            }

            return true;
        }
        catch (JsonException ex)
        {
            errorMessage = $"Ongeldige JSON: {ex.Message}";
            return false;
        }
        catch (Exception ex)
        {
            errorMessage = $"Templatebestand kon niet gelezen worden ({ex.Message}).";
            return false;
        }
    }

    public bool TryFormatUserTemplateJson(out string message)
    {
        if (string.IsNullOrWhiteSpace(UserTemplateFilePath))
        {
            message = "Persoonlijke template is niet geconfigureerd.";
            return false;
        }

        if (!File.Exists(UserTemplateFilePath))
        {
            var initMessage = EnsureUserTemplateInitialized();
            if (!string.IsNullOrWhiteSpace(initMessage))
            {
                message = initMessage;
            }
        }

        try
        {
            var json = File.ReadAllText(UserTemplateFilePath);
            using var document = JsonDocument.Parse(json);

            if (document.RootElement.ValueKind is not (JsonValueKind.Object or JsonValueKind.Array))
            {
                message = "Template JSON moet een object met profielen of een lijst met paden zijn.";
                return false;
            }

            var prettyJson = JsonSerializer.Serialize(document.RootElement, new JsonSerializerOptions
            {
                WriteIndented = true
            });

            File.WriteAllText(UserTemplateFilePath, prettyJson + Environment.NewLine);
            message = $"Template geformatteerd: {UserTemplateFilePath}";
            return true;
        }
        catch (JsonException ex)
        {
            message = $"Formatteren mislukt door ongeldige JSON: {ex.Message}";
            return false;
        }
        catch (Exception ex)
        {
            message = $"Formatteren mislukt ({ex.Message}).";
            return false;
        }
    }

    public bool TryWriteSampleUserTemplate(out string message, bool overwriteExisting)
    {
        if (string.IsNullOrWhiteSpace(UserTemplateFilePath))
        {
            message = "Persoonlijke template is niet geconfigureerd.";
            return false;
        }

        try
        {
            var directory = Path.GetDirectoryName(UserTemplateFilePath);
            if (!string.IsNullOrWhiteSpace(directory))
            {
                Directory.CreateDirectory(directory);
            }

            if (!overwriteExisting && File.Exists(UserTemplateFilePath) && new FileInfo(UserTemplateFilePath).Length > 0)
            {
                message = "Template bevat al inhoud en is niet overschreven.";
                return false;
            }

            var payload = new Dictionary<string, IReadOnlyList<string>>(StringComparer.OrdinalIgnoreCase)
            {
                [BusinessProfile] = _businessSample,
                [PrivateProfile] = _privateSample
            };

            var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true });
            File.WriteAllText(UserTemplateFilePath, json + Environment.NewLine);
            message = $"Voorbeeldtemplate opgeslagen: {UserTemplateFilePath}";
            return true;
        }
        catch (Exception ex)
        {
            message = $"Voorbeeldtemplate kon niet opgeslagen worden ({ex.Message}).";
            return false;
        }
    }

    public bool TryCreateUserTemplateBackup(out string message, out string? backupFilePath)
    {
        backupFilePath = null;

        if (string.IsNullOrWhiteSpace(UserTemplateFilePath))
        {
            message = "Persoonlijke template is niet geconfigureerd.";
            return false;
        }

        if (!File.Exists(UserTemplateFilePath))
        {
            message = "Geen persoonlijke template gevonden om te back-uppen.";
            return false;
        }

        try
        {
            var directory = Path.GetDirectoryName(UserTemplateFilePath) ?? string.Empty;
            Directory.CreateDirectory(directory);

            var timestamp = DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture);
            var backupName = $"template.user.backup-{timestamp}.json";
            var candidatePath = Path.Combine(directory, backupName);
            var suffix = 1;

            while (File.Exists(candidatePath))
            {
                backupName = $"template.user.backup-{timestamp}-{suffix}.json";
                candidatePath = Path.Combine(directory, backupName);
                suffix++;
            }

            File.Copy(UserTemplateFilePath, candidatePath, overwrite: false);
            backupFilePath = candidatePath;
            message = $"Backup aangemaakt: {candidatePath}";
            return true;
        }
        catch (Exception ex)
        {
            message = $"Backup aanmaken mislukt ({ex.Message}).";
            return false;
        }
    }

    private TemplateLoadResult TryLoadTemplateFromFile(string templateFilePath, string profileKey)
    {
        var fileName = Path.GetFileName(templateFilePath);

        try
        {
            if (!File.Exists(templateFilePath))
            {
                return new TemplateLoadResult(Array.Empty<string>(), $"{fileName} niet gevonden.");
            }

            using var stream = File.OpenRead(templateFilePath);
            using var document = JsonDocument.Parse(stream);

            if (TryReadTemplatePaths(document.RootElement, profileKey, out var paths, out var parseWarning) &&
                paths.Count > 0)
            {
                return new TemplateLoadResult(paths, parseWarning);
            }

            var warning = parseWarning ?? $"{fileName} is leeg of ongeldig.";
            return new TemplateLoadResult(Array.Empty<string>(), warning);
        }
        catch (Exception ex)
        {
            return new TemplateLoadResult(Array.Empty<string>(), $"{fileName} kon niet gelezen worden ({ex.Message}).");
        }
    }

    private static string? MergeWarnings(IEnumerable<string> warnings, string? additionalWarning)
    {
        var allWarnings = warnings
            .Where(message => !string.IsNullOrWhiteSpace(message))
            .Select(message => message.Trim())
            .ToList();

        if (!string.IsNullOrWhiteSpace(additionalWarning))
        {
            allWarnings.Add(additionalWarning.Trim());
        }

        return allWarnings.Count == 0 ? null : string.Join(" ", allWarnings.Distinct());
    }

    private void WriteFallbackTemplateFile(string destinationPath)
    {
        var payload = new Dictionary<string, IReadOnlyList<string>>(StringComparer.OrdinalIgnoreCase)
        {
            [BusinessProfile] = _businessFallback,
            [PrivateProfile] = _privateFallback
        };

        var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true });
        File.WriteAllText(destinationPath, json);
    }

    private IReadOnlyList<string> GetFallback(string profileKey)
    {
        return profileKey == PrivateProfile ? _privateFallback : _businessFallback;
    }

    private static string NormalizeProfile(string? profileKey)
    {
        return string.Equals(profileKey, PrivateProfile, StringComparison.OrdinalIgnoreCase)
            ? PrivateProfile
            : BusinessProfile;
    }

    private static bool TryReadTemplatePaths(
        JsonElement root,
        string profileKey,
        out IReadOnlyList<string> paths,
        out string? warning)
    {
        warning = null;

        if (root.ValueKind == JsonValueKind.Array)
        {
            var legacyPaths = NormalizeTemplatePaths(ReadStringArray(root));
            if (profileKey == PrivateProfile)
            {
                warning = "template.json gebruikt legacy formaat zonder profielen. Standaardtemplate voor particulier wordt gebruikt.";
                paths = Array.Empty<string>();
                return false;
            }

            if (legacyPaths.Count == 0)
            {
                paths = Array.Empty<string>();
                return false;
            }

            paths = legacyPaths;
            return true;
        }

        if (root.ValueKind == JsonValueKind.Object)
        {
            var dictionary = JsonSerializer.Deserialize<Dictionary<string, List<string?>>>(root.GetRawText(),
                new JsonSerializerOptions { PropertyNameCaseInsensitive = true });

            if (dictionary is not null &&
                dictionary.TryGetValue(profileKey, out var selectedProfilePaths))
            {
                var normalized = NormalizeTemplatePaths(selectedProfilePaths);
                if (normalized.Count > 0)
                {
                    paths = normalized;
                    return true;
                }
            }

            warning = $"Profiel '{profileKey}' ontbreekt of is leeg in template.json. Standaardtemplate wordt gebruikt.";
            paths = Array.Empty<string>();
            return false;
        }

        paths = Array.Empty<string>();
        return false;
    }

    private static IEnumerable<string?> ReadStringArray(JsonElement arrayElement)
    {
        foreach (var item in arrayElement.EnumerateArray())
        {
            yield return item.ValueKind == JsonValueKind.String ? item.GetString() : null;
        }
    }

    private static IReadOnlyList<string> NormalizeTemplatePaths(IEnumerable<string?>? rawPaths)
    {
        if (rawPaths is null)
        {
            return Array.Empty<string>();
        }

        var comparison = OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;
        return rawPaths
            .Where(path => !string.IsNullOrWhiteSpace(path))
            .Select(path => path!.Trim())
            .Distinct(comparison)
            .ToList();
    }
}
