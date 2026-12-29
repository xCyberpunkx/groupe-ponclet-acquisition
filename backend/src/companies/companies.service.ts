import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { BusinessEntity } from '../entities/business-entity.entity.js';
import { Company } from '../entities/company.entity.js';

@Injectable()
export class CompaniesService {
  constructor(
    @InjectRepository(Company)
    private readonly companiesRepository: Repository<Company>,

    @InjectRepository(BusinessEntity)
    private readonly entitiesRepository: Repository<BusinessEntity>,
  ) {}

  /**
   * Return companies belonging to one authenticated entity.
   */
  findAllForEntity(entityId: string): Promise<Company[]> {
    return this.companiesRepository.find({
      where: {
        entity: {
          id: entityId,
        },
      },

      relations: {
        entity: true,
      },

      order: {
        name: 'ASC',
      },
    });
  }

  /**
   * Retrieve one company only if it belongs to the requested entity.
   */
  async findOneForEntity(
    companyId: string,
    entityId: string,
  ): Promise<Company> {
    const company = await this.companiesRepository.findOne({
      where: {
        id: companyId,
        entity: {
          id: entityId,
        },
      },

      relations: {
        entity: true,
      },
    });

    if (!company) {
      throw new NotFoundException('Company not found.');
    }

    return company;
  }

  /**
   * Find an existing business entity by its name.
   * Used for internal entity lookup, not authorization.
   */
  findEntityByName(name: string): Promise<BusinessEntity | null> {
    return this.entitiesRepository.findOneBy({ name });
  }
}