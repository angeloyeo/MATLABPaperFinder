"""University country associations taken from OpenAlex institution records."""


def university_countries(works):
    mapping = {}
    for work in works:
        for author in work.get('authorships', []):
            for institution in author.get('institutions', []):
                name, country = institution.get('display_name'), institution.get('country_code')
                if institution.get('type') == 'education' and name and country:
                    mapping.setdefault(name, set()).add(country)
    return {name: sorted(countries) for name, countries in mapping.items()}


def combine_countries(*mappings):
    combined = {}
    for mapping in mappings:
        for name, countries in mapping.items():
            combined.setdefault(name, set()).update(countries)
    return {name: sorted(countries) for name, countries in combined.items()}
