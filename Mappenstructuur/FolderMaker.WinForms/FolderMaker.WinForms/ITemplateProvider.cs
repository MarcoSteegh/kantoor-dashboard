namespace FolderMaker.WinForms;

internal interface ITemplateProvider
{
    TemplateLoadResult GetTemplate(string profileKey);
}
