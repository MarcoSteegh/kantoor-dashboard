namespace FolderMaker.WinForms;

internal sealed record FolderInputValidationResult(bool IsValid, string? Message);

internal sealed record FolderGenerationPlan(
    string BasePath,
    string RequestedFolderName,
    string SafeFolderName,
    IReadOnlyList<string> OrderedPaths,
    IReadOnlyList<string> InvalidTemplatePaths);

internal sealed class FolderGenerationService
{
    public FolderInputValidationResult ValidateInput(string klantnaam, int start, int einde)
    {
        if (string.IsNullOrWhiteSpace(klantnaam))
        {
            return new FolderInputValidationResult(false, "Klantnaam is verplicht.");
        }

        if (start > einde)
        {
            return new FolderInputValidationResult(false, "Startjaar moet kleiner of gelijk zijn aan eindjaar.");
        }

        if (einde - start > 5)
        {
            return new FolderInputValidationResult(false, "Het jaarbereik is te groot (max 5 jaar).");
        }

        return new FolderInputValidationResult(true, null);
    }

    public FolderGenerationPlan PrepareGeneration(
        string rootPath,
        string klantnaam,
        string? klantnummer,
        int start,
        int einde,
        IEnumerable<string?> templatePaths)
    {
        var safeFolderName = BuildSafeFolderName(klantnaam, klantnummer);
        var requestedFolderName = BuildRequestedFolderName(klantnaam, klantnummer);
        var basePath = ResolveBasePath(rootPath, safeFolderName);

        var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        var uniquePaths = new HashSet<string>(comparison == StringComparison.OrdinalIgnoreCase
            ? StringComparer.OrdinalIgnoreCase
            : StringComparer.Ordinal);
        var invalidTemplatePaths = new List<string>();

        foreach (var rel in TemplatePathBuilder.ExpandTemplatePaths(templatePaths, start, einde))
        {
            if (!TemplatePathBuilder.TryBuildSafeTargetPath(basePath, rel, out var fullPath))
            {
                invalidTemplatePaths.Add(rel);
                continue;
            }

            uniquePaths.Add(fullPath);
        }

        var orderedPaths = uniquePaths.OrderBy(path => path, StringComparer.CurrentCultureIgnoreCase).ToList();
        return new FolderGenerationPlan(basePath, requestedFolderName, safeFolderName, orderedPaths, invalidTemplatePaths);
    }

    public List<string> CreateDirectories(IReadOnlyList<string> paths, IProgress<int> progress, CancellationToken cancellationToken)
    {
        var created = new List<string>(paths.Count);
        var createdCount = 0;

        foreach (var path in paths)
        {
            cancellationToken.ThrowIfCancellationRequested();
            Directory.CreateDirectory(path);
            created.Add(path);
            createdCount++;
            progress.Report(createdCount);
        }

        return created;
    }

    private static string BuildSafeFolderName(string klantnaam, string? klantnummer)
    {
        var invalidChars = new HashSet<char>(Path.GetInvalidFileNameChars());
        var cleanedName = new string(klantnaam.Where(c => !invalidChars.Contains(c)).ToArray())
            .Trim()
            .TrimEnd('.', ' ');
        var cleanedNum = string.IsNullOrWhiteSpace(klantnummer)
            ? string.Empty
            : new string(klantnummer.Where(c => !invalidChars.Contains(c)).ToArray())
                .Trim()
                .TrimEnd('.', ' ');

        var parts = string.IsNullOrEmpty(cleanedNum)
            ? new[] { cleanedName }
            : new[] { cleanedName, cleanedNum };

        var result = string.Join("_", parts.Where(p => !string.IsNullOrWhiteSpace(p)).Select(p => p.Trim()));
        return string.IsNullOrWhiteSpace(result) ? "Klant" : result;
    }

    private static string ResolveBasePath(string rootPath, string safeBaseName)
    {
        var normalizedRoot = Path.GetFullPath(rootPath)
            .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var rootFolderName = Path.GetFileName(normalizedRoot);

        var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        if (string.Equals(rootFolderName, safeBaseName, comparison))
        {
            return normalizedRoot;
        }

        return Path.Combine(normalizedRoot, safeBaseName);
    }

    private static string BuildRequestedFolderName(string klantnaam, string? klantnummer)
    {
        var trimmedName = klantnaam.Trim();
        var trimmedNumber = klantnummer?.Trim() ?? string.Empty;

        return string.IsNullOrWhiteSpace(trimmedNumber)
            ? trimmedName
            : $"{trimmedName}_{trimmedNumber}";
    }
}
