namespace FolderMaker.WinForms.Tests;

public class TemplatePathBuilderTests
{
    [Fact]
    public void ExpandTemplatePaths_ExpandsYearPlaceholderAcrossRange()
    {
        var template = new[]
        {
            "{year}/Jaardossier",
            "Permanent dossier/P1 - Basisgegevens"
        };

        var result = TemplatePathBuilder.ExpandTemplatePaths(template, 2024, 2025).ToList();

        Assert.Equal(4, result.Count);
        Assert.Contains("2024/Jaardossier", result);
        Assert.Contains("2025/Jaardossier", result);
        Assert.Equal(2, result.Count(x => x == "Permanent dossier/P1 - Basisgegevens"));
    }

    [Fact]
    public void TryBuildSafeTargetPath_RejectsTraversalAndAcceptsChildPath()
    {
        var basePath = Path.Combine(Path.GetTempPath(), "FolderMakerTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(basePath);

        var valid = TemplatePathBuilder.TryBuildSafeTargetPath(basePath, "2024/Jaardossier", out var validPath);
        var traversal = TemplatePathBuilder.TryBuildSafeTargetPath(basePath, "../outside", out _);
        var rooted = TemplatePathBuilder.TryBuildSafeTargetPath(basePath, Path.GetPathRoot(basePath) ?? "C:\\", out _);

        Assert.True(valid);
        Assert.StartsWith(Path.GetFullPath(basePath), validPath, OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal);
        Assert.False(traversal);
        Assert.False(rooted);
    }

    [Fact]
    public void ExpandTemplatePaths_SkipsNullOrWhitespaceEntries()
    {
        var template = new string?[]
        {
            "{year}/Jaardossier",
            null,
            "   "
        };

        var result = TemplatePathBuilder.ExpandTemplatePaths(template, 2024, 2024).ToList();

        Assert.Single(result);
        Assert.Equal("2024/Jaardossier", result[0]);
    }
}
